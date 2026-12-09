import { readFile, writeFile } from 'node:fs/promises'
import { arch, availableParallelism, release } from 'node:os'
import { performance } from 'node:perf_hooks'

import { chromium, expect, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from '../tests/helpers'

const baseURL = 'http://127.0.0.1:4173'
const attempts = 20
const timeout = 10_000
const idleSeconds = 60
const sampleIntervalSeconds = 5
const samples = 12

type Task = 'home-cold' | 'store-cold' | 'home-warm' | 'store-warm'
type Attempt = {
  task: Task
  attempt: number
  status: 'success' | 'timeout' | 'failure'
  elapsedMs: number
}

async function ownBrowserMemory(pid: number) {
  const status = await readFile('/proc/' + pid + '/status', 'utf8')
  const read = (field: string) => {
    const value = status.match(new RegExp('^' + field + ':\\s+(\\d+) kB', 'm'))?.[1]
    return value === undefined ? null : Number(value) / 1024
  }
  return { rssMiB: read('VmRSS'), peakRssMiB: read('VmHWM') }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

test('production frontend with local synthetic Core fixtures', async () => {
  test.skip(!process.env.USECLOUD_PERFORMANCE_OUTPUT, 'Explicit local benchmark output required')
  const output = process.env.USECLOUD_PERFORMANCE_OUTPUT!
  const rows: Attempt[] = []
  const idle: { sample: number; rssMiB: number | null; peakRssMiB: number | null }[] = []
  const unexpected: string[] = []
  const catalog = await Promise.all(
    ['containers', 'files'].map(async (id) => ({
      manifest: parse(
        await readFile(
          new URL('../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
          'utf8',
        ),
      ),
      digest: 'fixture-' + id,
      trust: 'unsigned',
    })),
  )
  const server = await chromium.launchServer({
    host: '127.0.0.1',
    executablePath: process.env.USECLOUD_CHROMIUM,
  })
  const pid = server.process().pid!
  const browser = await chromium.connect(server.wsEndpoint())
  const environment = {
    browserVersion: browser.version(),
    nodeVersion: process.version,
    architecture: arch(),
    kernel: release(),
    availableParallelism: availableParallelism(),
    cpuMax: (await readFile('/sys/fs/cgroup/cpu.max', 'utf8')).trim(),
    memoryMax: (await readFile('/sys/fs/cgroup/memory.max', 'utf8')).trim(),
    meminfo: (await readFile('/proc/meminfo', 'utf8'))
      .split('\n')
      .filter((line) => /^(MemTotal|MemAvailable|SwapTotal):/.test(line)),
  }
  async function setup(page: Page) {
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (
        url.origin === baseURL &&
        !url.pathname.startsWith('/api/') &&
        !url.pathname.startsWith('/app-assets/')
      )
        return route.continue()
      unexpected.push(url.pathname)
      return route.abort()
    })
    await preparePage(page, 'dark')
    await page.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: {
          systemApplications: [
            {
              id: 'home',
              name: 'Home',
              route: '/',
              icon: 'home',
              colorRole: 'primary',
              desktop: false,
              dock: true,
            },
            {
              id: 'settings',
              name: 'Settings',
              route: '/settings',
              icon: 'settings',
              colorRole: 'secondary',
              desktop: true,
              dock: true,
            },
            {
              id: 'store',
              name: 'Store',
              route: '/store',
              icon: 'apps',
              colorRole: 'tertiary',
              desktop: true,
              dock: true,
            },
          ],
          applications: [],
        },
      }),
    )
    await page.route('**/api/v1/catalog', (route) =>
      route.fulfill({ json: { applications: catalog, source: 'local' } }),
    )
  }
  async function ready(page: Page, view: 'home' | 'store', started: number) {
    const targets =
      view === 'home'
        ? [
            page
              .getByRole('region', { name: 'System widgets' })
              .getByText('usecloud-dev', { exact: true }),
            page.getByRole('region', { name: 'System widgets' }).getByText('4 logical cores'),
          ]
        : [
            page.locator('[data-catalog-app="containers"]'),
            page.locator('[data-catalog-app="files"]'),
          ]
    for (const target of targets)
      await target.waitFor({
        state: 'visible',
        timeout: Math.max(1, timeout - (performance.now() - started)),
      })
  }
  async function measure(task: Task, attempt: number, page: Page, action: () => Promise<unknown>) {
    const started = performance.now()
    let status: Attempt['status'] = 'success'
    try {
      await action()
      await ready(page, task.startsWith('home') ? 'home' : 'store', started)
      if (performance.now() - started > timeout) status = 'timeout'
    } catch (error) {
      status =
        (error instanceof Error && error.name === 'TimeoutError') ||
        performance.now() - started >= timeout
          ? 'timeout'
          : 'failure'
    }
    rows.push({
      task,
      attempt,
      status,
      elapsedMs: Math.round((performance.now() - started) * 10) / 10,
    })
  }
  async function context() {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: 'dark',
      locale: 'en-US',
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
    })
    const page = await ctx.newPage()
    await setup(page)
    return { ctx, page }
  }
  let peak: Awaited<ReturnType<typeof ownBrowserMemory>> | null = null
  try {
    for (let i = 1; i <= attempts; i++) {
      const first = await context()
      try {
        await measure('home-cold', i, first.page, () =>
          first.page.goto(baseURL + '/', { waitUntil: 'domcontentloaded', timeout }),
        )
        await measure('store-warm', i, first.page, () =>
          first.page
            .getByRole('navigation', { name: 'Primary navigation' })
            .getByRole('link', { name: 'Store' })
            .click({ timeout }),
        )
      } finally {
        await first.ctx.close()
      }
      const second = await context()
      try {
        await measure('store-cold', i, second.page, () =>
          second.page.goto(baseURL + '/store', { waitUntil: 'domcontentloaded', timeout }),
        )
        await measure('home-warm', i, second.page, () =>
          second.page
            .getByRole('navigation', { name: 'Primary navigation' })
            .getByRole('link', { name: 'Home' })
            .click({ timeout }),
        )
      } finally {
        await second.ctx.close()
      }
    }
    const { ctx, page } = await context()
    try {
      await page.goto(baseURL + '/')
      await ready(page, 'home', performance.now())
      await wait(idleSeconds * 1000)
      for (let i = 1; i <= samples; i++) {
        idle.push({ sample: i, ...(await ownBrowserMemory(pid)) })
        if (i < samples) await wait(sampleIntervalSeconds * 1000)
      }
    } finally {
      await ctx.close()
    }
    peak = await ownBrowserMemory(pid)
  } finally {
    await browser.close()
    await server.close()
    await writeFile(
      output,
      JSON.stringify(
        {
          browser: 'Chromium',
          environment,
          attempts,
          timeoutMs: timeout,
          idleSeconds,
          sampleIntervalSeconds,
          rows,
          idle,
          finalBrowserProcessMemory: peak,
          unexpectedRequestCount: unexpected.length,
        },
        null,
        2,
      ) + '\n',
    )
  }
  expect(rows).toHaveLength(attempts * 4)
  expect(unexpected).toEqual([])
  expect(idle).toHaveLength(samples)
})
