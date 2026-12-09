import { createHash } from 'node:crypto'
import { open, readFile } from 'node:fs/promises'
import { arch, availableParallelism, release } from 'node:os'
import { performance } from 'node:perf_hooks'

import { chromium, expect, type Page, test } from '@playwright/test'

import { createFixtureRouter } from './fixtureRouter'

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
  status: 'success' | 'timeout' | 'failure' | 'skipped-prerequisite'
  elapsedMs: number | null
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
  const revision = process.env.USECLOUD_PERFORMANCE_REVISION
  const npmVersion = process.env.USECLOUD_PERFORMANCE_NPM_VERSION
  if (!revision || !/^[0-9a-f]{40}$/.test(revision) || !npmVersion)
    throw new Error('Provide measured application revision and npm version')
  const outputFile = await open(output, 'wx')
  const startedAt = new Date().toISOString()
  const rows: Attempt[] = []
  const idle: { sample: number; rssMiB: number | null; peakRssMiB: number | null }[] = []
  const { setup, counts, unexpected } = await createFixtureRouter(baseURL)
  const server = await chromium.launchServer({
    host: '127.0.0.1',
    executablePath: process.env.USECLOUD_CHROMIUM,
  })
  const pid = server.process().pid!
  const browser = await chromium.connect(server.wsEndpoint())
  const environment = {
    os: (await readFile('/etc/os-release', 'utf8'))
      .split('\n')
      .find((line) => line.startsWith('PRETTY_NAME='))
      ?.slice(12)
      .replace(/^"|"$/g, ''),
    npmVersion,
    measuredApplicationRevision: revision,
    harnessSha256: createHash('sha256')
      .update(await readFile(new URL(import.meta.url)))
      .digest('hex'),
    fixtureRouterSha256: createHash('sha256')
      .update(await readFile(new URL('./fixtureRouter.ts', import.meta.url)))
      .digest('hex'),
    buildManifestSha256: createHash('sha256')
      .update(await readFile(new URL('../../dist/.vite/manifest.json', import.meta.url)))
      .digest('hex'),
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
    return status
  }
  async function context() {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: 'dark',
      locale: 'en-US',
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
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
        const home = await measure('home-cold', i, first.page, () =>
          first.page.goto(baseURL + '/', { waitUntil: 'domcontentloaded', timeout }),
        )
        if (home !== 'success')
          rows.push({
            task: 'store-warm',
            attempt: i,
            status: 'skipped-prerequisite',
            elapsedMs: null,
          })
        else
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
        const store = await measure('store-cold', i, second.page, () =>
          second.page.goto(baseURL + '/store', { waitUntil: 'domcontentloaded', timeout }),
        )
        if (store !== 'success')
          rows.push({
            task: 'home-warm',
            attempt: i,
            status: 'skipped-prerequisite',
            elapsedMs: null,
          })
        else
          await measure('home-warm', i, second.page, () =>
            second.page
              .getByRole('navigation', { name: 'Primary navigation' })
              .getByRole('link', { name: 'Home' })
              .click({ timeout }),
          )
      } finally {
        await second.ctx.close()
      }
      await checkpoint(false)
    }
    const { ctx, page } = await context()
    try {
      await page.goto(baseURL + '/')
      await ready(page, 'home', performance.now())
      await wait(idleSeconds * 1000)
      for (let i = 1; i <= samples; i++) {
        idle.push({ sample: i, ...(await ownBrowserMemory(pid)) })
        await checkpoint(false)
        if (i < samples) await wait(sampleIntervalSeconds * 1000)
      }
    } finally {
      await ctx.close()
    }
    peak = await ownBrowserMemory(pid)
  } finally {
    try {
      await checkpoint(rows.length === attempts * 4 && idle.length === samples && peak !== null)
    } finally {
      await outputFile.close()
      await browser.close()
      await server.close()
    }
  }
  async function checkpoint(complete: boolean) {
    const raw =
      JSON.stringify(
        {
          schemaVersion: 2,
          complete,
          startedAt,
          recordedAt: new Date().toISOString(),
          browser: 'Chromium',
          environment,
          attempts,
          timeoutMs: timeout,
          idleSeconds,
          sampleIntervalSeconds,
          rows,
          idle,
          finalBrowserProcessMemory: peak,
          requestCounts: counts,
          unexpectedRequestCount: unexpected.length,
          unexpectedRequests: unexpected,
        },
        null,
        2,
      ) + '\n'
    const bytes = Buffer.from(raw)
    await outputFile.write(bytes, 0, bytes.length, 0)
    await outputFile.truncate(bytes.length)
  }
  expect(rows).toHaveLength(attempts * 4)
  expect(unexpected).toEqual([])
  expect(idle).toHaveLength(samples)
})
