import { open } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'

import { chromium, expect, test } from '@playwright/test'

import {
  collectEnvironment,
  createCleanupStack,
  startStaticServer,
  stopStaticServer,
} from './benchmarkRuntime'
import { maximumObservedTreeRss, type MemorySample, sampleMemory } from './processMemory'
import { createWindowCycleFixtureRouter, type FixtureCounts } from './windowCycleFixtureRouter'
import { type CycleStatus, measurePhase, ready } from './windowCycleTiming'

const baseURL = 'http://127.0.0.1:4310'
const cycles = 20
const timeout = 10_000
const idleSeconds = 60
const sampleIntervalSeconds = 5
const samples = 12
const surfaces = ['store', 'files', 'backup'] as const
type Surface = (typeof surfaces)[number]
type RunName = 'baseline' | 'window-cycle'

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
type RunFailure = { run: RunName | null; stage: string }

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

test('window open/close cycles with synthetic fixtures', async () => {
  test.skip(!process.env.USECLOUD_WINDOW_CYCLE_OUTPUT, 'Explicit local benchmark output required')
  const output = process.env.USECLOUD_WINDOW_CYCLE_OUTPUT!
  const revision = process.env.USECLOUD_WINDOW_CYCLE_REVISION
  const npmVersion = process.env.USECLOUD_WINDOW_CYCLE_NPM_VERSION
  if (!revision || !/^[0-9a-f]{40}$/.test(revision) || !npmVersion)
    throw new Error('Provide a source revision label and npm version')
  const outputFile = await open(output, 'wx')
  const startedAt = new Date().toISOString()
  const rows: CycleRow[] = []
  const idle: IdleSample[] = []
  const finalSample: Partial<Record<RunName, MemorySample>> = {}
  const failures: RunFailure[] = []
  let fixtureRouter: Awaited<ReturnType<typeof createWindowCycleFixtureRouter>> | undefined
  let environment: Awaited<ReturnType<typeof collectEnvironment>> | undefined
  let browserVersionRecorded = false
  let startupStage = 'fixture-router'
  const emptyCounts: FixtureCounts = { static: 0, fixture: 0, appAsset: 0 }

  async function checkpoint() {
    const complete =
      rows.length === cycles * 2 &&
      idle.length === samples * 2 &&
      finalSample.baseline !== undefined &&
      finalSample['window-cycle'] !== undefined
    const unexpected = fixtureRouter?.unexpected ?? []
    const successful =
      complete &&
      rows.every((row) => row.status === 'success') &&
      unexpected.length === 0 &&
      failures.length === 0
    const maximumObservedSampledTreeRssMiB = Object.fromEntries(
      (['baseline', 'window-cycle'] as const).map((run) => {
        return [
          run,
          maximumObservedTreeRss([
            ...rows.filter((row) => row.run === run).map((row) => row.memory),
            ...idle.filter((row) => row.run === run).map((row) => row.memory),
            finalSample[run],
          ]),
        ]
      }),
    )
    const raw =
      JSON.stringify(
        {
          schemaVersion: 2,
          complete,
          successful,
          failures,
          startedAt,
          recordedAt: new Date().toISOString(),
          browser: 'Chromium',
          environment: environment ?? null,
          cycles,
          timeoutMs: timeout,
          idleSeconds,
          sampleIntervalSeconds,
          samples,
          rows,
          idle,
          finalSample,
          maximumObservedSampledTreeRssMiB,
          requestCounts: fixtureRouter?.counts ?? emptyCounts,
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
    const cleanup = createCleanupStack()
    let stage = 'start-static-server'
    try {
      const server = await startStaticServer(4310)
      cleanup.add('static-server', () => stopStaticServer(server))
      stage = 'launch-browser-server'
      const browserServer = await chromium.launchServer({
        host: '127.0.0.1',
        executablePath: process.env.USECLOUD_CHROMIUM,
      })
      cleanup.add('browser-server', () => browserServer.close())
      stage = 'connect-browser'
      const browser = await chromium.connect(browserServer.wsEndpoint())
      cleanup.add('browser', () => browser.close())
      const browserPid = browserServer.process().pid!
      if (!browserVersionRecorded) {
        ;(environment as Record<string, unknown>).browserVersion = browser.version()
        browserVersionRecorded = true
      }
      stage = 'create-context'
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        colorScheme: 'dark',
        locale: 'en-US',
        timezoneId: 'UTC',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      })
      cleanup.add('context', () => context.close())
      stage = 'create-page'
      const page = await context.newPage()
      stage = 'setup-fixtures'
      await fixtureRouter!.setup(page)
      stage = 'initial-navigation'
      await page.goto(baseURL + '/', { waitUntil: 'domcontentloaded', timeout })
      await ready(page, 'home', performance.now(), timeout)
      stage = 'measured-cycles'
      for (let i = 1; i <= cycles; i++) {
        const surface: Surface = runName === 'baseline' ? 'store' : surfaces[i % 3]
        const open = await measurePhase(
          page,
          surface,
          () =>
            page
              .getByRole('navigation', { name: 'Primary navigation' })
              .getByRole('link', { name: surfaceNames[surface] })
              .click({ timeout }),
          timeout,
        )
        const close: { status: CycleStatus; elapsedMs: number | null } =
          open.status === 'success'
            ? await measurePhase(
                page,
                'home',
                () =>
                  page
                    .getByRole('button', { name: 'Close ' + surfaceNames[surface], exact: true })
                    .click({ timeout }),
                timeout,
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
        await checkpoint()
      }
      stage = 'idle-sampling'
      await wait(idleSeconds * 1000)
      for (let i = 1; i <= samples; i++) {
        idle.push({ run: runName, sample: i, memory: await sampleMemory(browserPid, server.pid!) })
        await checkpoint()
        if (i < samples) await wait(sampleIntervalSeconds * 1000)
      }
      finalSample[runName] = await sampleMemory(browserPid, server.pid!)
    } catch (error) {
      failures.push({ run: runName, stage })
      throw error
    } finally {
      for (const label of await cleanup.close())
        failures.push({ run: runName, stage: 'cleanup-' + label })
    }
    if (failures.length > 0) throw new Error('Benchmark resource cleanup failed')
  }

  try {
    await checkpoint()
    try {
      fixtureRouter = await createWindowCycleFixtureRouter(baseURL)
      startupStage = 'collect-environment'
      environment = await collectEnvironment(revision, npmVersion)
    } catch (error) {
      failures.push({ run: null, stage: startupStage })
      throw error
    }
    await runRun('baseline')
    await runRun('window-cycle')
  } finally {
    try {
      await checkpoint()
    } finally {
      await outputFile.close()
    }
  }
  expect(rows).toHaveLength(cycles * 2)
  expect(idle).toHaveLength(samples * 2)
  expect(rows.filter((row) => row.status !== 'success')).toEqual([])
  expect(fixtureRouter?.unexpected).toEqual([])
  expect(failures).toEqual([])
})
