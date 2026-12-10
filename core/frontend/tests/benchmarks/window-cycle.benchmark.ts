import { open } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'

import { chromium, expect, type Locator, type Page, test } from '@playwright/test'

import { collectEnvironment, startStaticServer } from './benchmarkRuntime'
import { type MemorySample, sampleMemory } from './processMemory'
import { createWindowCycleFixtureRouter } from './windowCycleFixtureRouter'

const baseURL = 'http://127.0.0.1:4310'
const cycles = 20
const timeout = 10_000
const idleSeconds = 60
const sampleIntervalSeconds = 5
const samples = 12
const surfaces = ['store', 'files', 'backup'] as const
type Surface = (typeof surfaces)[number]
type RunName = 'baseline' | 'window-cycle'
type View = 'home' | Surface
type CycleStatus = 'success' | 'timeout' | 'failure' | 'skipped-prerequisite'

const surfaceNames: Record<Surface, string> = { store: 'Store', files: 'Files', backup: 'Backup' }

type CycleRow = {
  run: RunName
  cycle: number
  surface: Surface
  status: CycleStatus
  openMs: number | null
  closeMs: number | null
  totalMs: number | null
  memory: MemorySample
}
type IdleSample = { run: RunName; sample: number; memory: MemorySample }

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function ready(page: Page, view: View, started: number) {
  const targets: Locator[] =
    view === 'home'
      ? [
          page.getByRole('heading', { name: 'Home', exact: true }),
          page
            .getByRole('navigation', { name: 'Desktop applications' })
            .getByRole('link', { name: 'Files' }),
        ]
      : view === 'store'
        ? [page.locator('[data-catalog-app="files"]'), page.locator('[data-catalog-app="backup"]')]
        : view === 'files'
          ? [page.getByRole('button', { name: 'pilot-note.txt', exact: true })]
          : [page.getByRole('heading', { name: 'Restore point available' })]
  for (const target of targets)
    await target.waitFor({
      state: 'visible',
      timeout: Math.max(1, timeout - (performance.now() - started)),
    })
}

async function measurePhase(
  page: Page,
  view: View,
  action: () => Promise<unknown>,
): Promise<{ status: CycleStatus; elapsedMs: number }> {
  const started = performance.now()
  let status: CycleStatus = 'success'
  try {
    await action()
    await ready(page, view, started)
    if (performance.now() - started > timeout) status = 'timeout'
  } catch (error) {
    status =
      (error instanceof Error && error.name === 'TimeoutError') ||
      performance.now() - started >= timeout
        ? 'timeout'
        : 'failure'
  }
  return { status, elapsedMs: Math.round((performance.now() - started) * 10) / 10 }
}

test('window open/close cycles with synthetic fixtures', async () => {
  test.skip(!process.env.USECLOUD_WINDOW_CYCLE_OUTPUT, 'Explicit local benchmark output required')
  const output = process.env.USECLOUD_WINDOW_CYCLE_OUTPUT!
  const revision = process.env.USECLOUD_WINDOW_CYCLE_REVISION
  const npmVersion = process.env.USECLOUD_WINDOW_CYCLE_NPM_VERSION
  if (!revision || !/^[0-9a-f]{40}$/.test(revision) || !npmVersion)
    throw new Error('Provide measured application revision and npm version')
  const outputFile = await open(output, 'wx')
  const startedAt = new Date().toISOString()
  const rows: CycleRow[] = []
  const idle: IdleSample[] = []
  const peak: Partial<Record<RunName, MemorySample>> = {}
  const { setup, counts, unexpected } = await createWindowCycleFixtureRouter(baseURL)
  const environment = await collectEnvironment(revision, npmVersion)
  let browserVersionRecorded = false

  async function checkpoint(complete: boolean) {
    const raw =
      JSON.stringify(
        {
          schemaVersion: 1,
          complete,
          startedAt,
          recordedAt: new Date().toISOString(),
          browser: 'Chromium',
          environment,
          cycles,
          timeoutMs: timeout,
          idleSeconds,
          sampleIntervalSeconds,
          samples,
          rows,
          idle,
          peak,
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

  async function runRun(runName: RunName) {
    const server = await startStaticServer(4310)
    const browserServer = await chromium.launchServer({
      host: '127.0.0.1',
      executablePath: process.env.USECLOUD_CHROMIUM,
    })
    const browser = await chromium.connect(browserServer.wsEndpoint())
    const browserPid = browserServer.process().pid!
    if (!browserVersionRecorded) {
      ;(environment as Record<string, unknown>).browserVersion = browser.version()
      browserVersionRecorded = true
    }
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: 'dark',
      locale: 'en-US',
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    await setup(page)
    try {
      await page.goto(baseURL + '/', { waitUntil: 'domcontentloaded', timeout })
      await ready(page, 'home', performance.now())
      for (let i = 1; i <= cycles; i++) {
        const surface: Surface = runName === 'baseline' ? 'store' : surfaces[i % 3]
        const open = await measurePhase(page, surface, () =>
          page
            .getByRole('navigation', { name: 'Primary navigation' })
            .getByRole('link', { name: surfaceNames[surface] })
            .click({ timeout }),
        )
        const close: { status: CycleStatus; elapsedMs: number | null } =
          open.status === 'success'
            ? await measurePhase(page, 'home', () =>
                page
                  .getByRole('button', { name: 'Close ' + surfaceNames[surface], exact: true })
                  .click({ timeout }),
              )
            : { status: 'skipped-prerequisite', elapsedMs: null }
        const memory = await sampleMemory(browserPid, server.pid!)
        rows.push({
          run: runName,
          cycle: i,
          surface,
          status: open.status === 'success' ? close.status : open.status,
          openMs: open.elapsedMs,
          closeMs: close.elapsedMs,
          totalMs:
            close.elapsedMs !== null
              ? Math.round((open.elapsedMs + close.elapsedMs) * 10) / 10
              : open.elapsedMs,
          memory,
        })
        await checkpoint(false)
      }
      await wait(idleSeconds * 1000)
      for (let i = 1; i <= samples; i++) {
        idle.push({ run: runName, sample: i, memory: await sampleMemory(browserPid, server.pid!) })
        await checkpoint(false)
        if (i < samples) await wait(sampleIntervalSeconds * 1000)
      }
      peak[runName] = await sampleMemory(browserPid, server.pid!)
    } finally {
      await context.close()
      await browser.close()
      await browserServer.close()
      server.kill()
    }
  }

  try {
    await runRun('baseline')
    await runRun('window-cycle')
  } finally {
    try {
      await checkpoint(
        rows.length === cycles * 2 &&
          idle.length === samples * 2 &&
          peak.baseline !== undefined &&
          peak['window-cycle'] !== undefined,
      )
    } finally {
      await outputFile.close()
    }
  }
  expect(rows).toHaveLength(cycles * 2)
  expect(idle).toHaveLength(samples * 2)
  expect(unexpected).toEqual([])
})
