// Local synthetic browser test for the Restore tab wording. Run from the
// repository root after building @usecloud/backup. Only synthetic fixtures are
// served; no real restore, download or file operation is performed.
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { chromium, expect } from '@playwright/test'

import { recoveryReport } from './recovery-report.mjs'
import { restoreCopy } from './restore-copy.mjs'

const app = 'apps/backup/frontend'
const fixture = 'https://backup.test'
const dist = new Set(await readdir(app + '/dist'))
const browser = await chromium.launch({ executablePath: process.env.USECLOUD_CHROMIUM })

// Sources are paths relative to shared storage, matching the Backup plan contract.
const source = 'photos'
const confirmed = {
  kind: 'backup',
  status: 'succeeded',
  time: '2026-11-01T09:00:00Z',
  snapshot: 'snap-old',
}
// A trial restore that passed for the confirmed snapshot; trials[0] is the latest.
const passedTrial = {
  snapshot: 'snap-old',
  status: 'succeeded',
  time: '2026-11-02T09:00:00Z',
  result: { bytes: 3072, folder: true, files: 1, directories: 2 },
}

// The synthetic state served by the route handler; each scenario reassigns it.
let jobs = []
let latestOperation
let trials
let unavailable = false

async function runAxe(page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual(
    [],
  )
}

// The section tabs animate background-color/color for duration-motion-short
// (150ms) when the active tab changes. An axe snapshot taken mid-transition
// would measure interpolated colors rather than the settled state a user sees,
// so motion is frozen to make the a11y check deterministic. The app renders in
// an open shadow root, so the override must be injected there, not on the
// document.
async function freezeMotion(page) {
  await page.waitForFunction(() =>
    Boolean(globalThis.document.querySelector('usecloud-backup-v0-16-0')?.shadowRoot),
  )
  await page.evaluate(() => {
    const host = globalThis.document.querySelector('usecloud-backup-v0-16-0')
    const style = globalThis.document.createElement('style')
    style.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}'
    host.shadowRoot.append(style)
  })
}

try {
  for (const [layout, width, height] of [
    ['desktop', 1440, 900],
    ['compact', 390, 844],
  ]) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({
        viewport: { width, height },
        colorScheme: theme,
        // The trial result formats byte and entry counts with toLocaleString();
        // pin en-US so the separator matches the locked wording in the specs.
        locale: 'en-US',
        timezoneId: 'UTC',
      })
      const page = await context.newPage()
      const unexpected = []
      const downloads = []
      const onDownload = (download) => downloads.push(download.url())
      page.on('download', onDownload)
      const selections = []
      let trialResponse
      let trialRequests = 0
      let holdState
      await page.route('**/*', async (route) => {
        const request = route.request()
        const url = new URL(request.url())
        if (
          url.origin === fixture &&
          request.method() === 'POST' &&
          url.pathname === '/api/apps/backup/restore' &&
          url.search === '?snapshot=snap-old&trial=1&plan=fixture-plan' &&
          trialResponse
        ) {
          trialRequests += 1
          return trialResponse === 'offline' ? route.abort('failed') : route.fulfill(trialResponse)
        }
        if (url.origin !== fixture || request.method() !== 'GET') {
          unexpected.push(request.method() + ' ' + url.pathname)
          return route.abort()
        }
        if (url.pathname === '/')
          return route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html><html lang="en" data-theme="${theme}"><title>Backup fixture</title><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/tokens.css"><body style="margin:0;height:100vh;background:var(--uc-surface);color:var(--uc-on-surface);font-family:system-ui"><usecloud-backup-v0-16-0></usecloud-backup-v0-16-0><script type="module">import '/dist/index.js'; document.querySelector('usecloud-backup-v0-16-0').host = {version:1,styles:['/dist/style.css'],permissions:[]};</script>`,
          })
        if (url.pathname === '/theme.css')
          return route.fulfill({ path: 'packages/theme/styles/theme.css' })
        if (url.pathname === '/tokens.css')
          return route.fulfill({ path: 'packages/theme/styles/tokens.css' })
        if (url.pathname.startsWith('/dist/') && dist.has(url.pathname.slice(6)))
          return route.fulfill({ path: app + url.pathname })
        if (url.pathname === '/api/apps/backup/state' && url.searchParams.has('plans'))
          return route.fulfill({
            json: {
              plans: [
                {
                  id: 'fixture-plan',
                  name: 'Family photos',
                  source,
                  latestBackup: jobs[0],
                  latestTrial: trials?.[0],
                },
              ],
              mediaConfigured: true,
            },
          })
        if (url.pathname === '/api/apps/backup/restore' && url.searchParams.has('pick')) {
          selections.push([request.method(), ...url.searchParams.entries()])
          return route.fulfill({
            headers: { 'Content-Disposition': 'attachment; filename=selected-files.tar' },
            body: 'synthetic download',
          })
        }
        if (url.pathname === '/api/apps/backup/restore' && url.searchParams.has('browse'))
          return route.fulfill({
            json: {
              entries:
                url.searchParams.get('folder') === 'scans'
                  ? [
                      { name: 'front & back.jpg', directory: false, size: 1500 },
                      { name: 'K.txt', directory: false, size: 1 },
                      { name: 'K.txt', directory: false, size: 1 },
                      { name: 'Kxtxt', directory: false, size: 1 },
                      { name: 'large.jpg', directory: false, size: 8388608 },
                    ]
                  : [
                      { name: 'notes.txt', directory: false, size: 12 },
                      { name: 'scans', directory: true, size: 0 },
                    ],
            },
          })
        if (url.pathname === '/api/apps/backup/state' && unavailable)
          return route.fulfill({
            status: unavailable === 403 ? 403 : 503,
            json: { error: { message: 'Fixture state unavailable' } },
          })
        if (url.pathname === '/api/apps/backup/state') {
          const json = {
            name: 'Family photos',
            source,
            sourceKind: 'directory',
            destination: 'media',
            mediaConfigured: true,
            jobs,
            ...(latestOperation && { latestOperation }),
            ...(trials && { trials }),
          }
          if (holdState) {
            const wait = holdState
            holdState = undefined
            await wait()
          }
          return route.fulfill({ json })
        }
        unexpected.push(request.method() + ' ' + url.pathname)
        return route.abort()
      })

      const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS
      const sections = page.getByRole('navigation', { name: 'Backup sections' })

      unavailable = false
      latestOperation = undefined
      await page.goto(fixture)
      // Reopen a recorded trial that predates the selected backup after a clock rollback.
      jobs = [{ ...confirmed, time: '2025-01-01T12:00:00Z' }]
      trials = [{ snapshot: confirmed.snapshot, status: 'succeeded', time: '2025-01-01T11:59:00Z' }]
      await page.reload()
      await freezeMotion(page)
      const tested = page.getByText('Tested restore', { exact: true })
      await expect(tested).toBeVisible()
      await expect(page.getByText('Trial passed', { exact: true })).toHaveCount(0)
      await expect(page.getByText('Result not confirmed', { exact: true })).toBeVisible()
      await tested.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      if (screenshots)
        await page.screenshot({
          path: screenshots + '/clock-overview-' + layout + '-' + theme + '.png',
        })
      await runAxe(page)
      await page.getByRole('button', { name: 'Restore readiness' }).press('Enter')
      const review = page.getByRole('region', { name: 'Restore readiness' })
      await expect(review.getByText('Result not confirmed')).toBeVisible()
      await expect(review.getByText(/SHA-256 matches/)).toHaveCount(0)
      await expect(review.locator('time[datetime="2025-01-01T11:59:00Z"]')).toBeVisible()
      await review.getByRole('button', { name: /Open Family photos/ }).press('Enter')
      const restoreTab = sections.getByRole('button', { name: 'Restore', exact: true })
      await restoreTab.focus()
      await page.keyboard.press('Enter')
      await page.getByLabel('Backup date').selectOption('snap-old')
      const region = page.getByRole('region', { name: 'Trial restore' })
      await expect(
        region.getByText(/Latest trial for this version: Result not confirmed/),
      ).toBeVisible()
      await expect(region.locator('time[datetime="2025-01-01T11:59:00Z"]')).toBeVisible()
      await expect(region.getByText(/Trial restore passed|SHA-256 matches/)).toHaveCount(0)
      await expect(region.getByRole('button', { name: /Go to recovery kit/ })).toHaveCount(0)
      await region.getByRole('button', { name: 'Run trial restore' }).focus()
      await expect(region.getByRole('button', { name: 'Run trial restore' })).toBeFocused()
      await region.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      if (screenshots)
        await page.screenshot({
          path: screenshots + '/clock-restore-' + layout + '-' + theme + '.png',
        })
      await runAxe(page)
      await page.evaluate(() => {
        globalThis.document.documentElement.style.fontSize = '200%'
      })
      expect(
        await page.evaluate(
          () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth,
        ),
      ).toBe(true)
      expect(await region.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await page.evaluate(() => {
        globalThis.document.documentElement.style.fontSize = ''
      })
      unavailable = 403
      await expect(page.getByRole('alert')).toContainText('Access to Backup status was denied.')
      await expect(region.getByRole('button', { name: 'Run trial restore' })).toBeDisabled()
      await expect(region.getByRole('button', { name: /Go to recovery kit/ })).toHaveCount(0)
      await expect(region.getByText(/Trial restore passed|SHA-256 matches/)).toHaveCount(0)
      page.off('download', onDownload)
      expect(downloads).toEqual([])
      expect(trialRequests).toBe(0)
      expect(unexpected).toEqual([])

      jobs = ['a', 'b'].map((id, i) => ({
        ...confirmed,
        snapshot: id.repeat(64),
        time: i ? '2026-10-01T09:00:00Z' : '2026-11-01T09:00:00.123456789Z',
      }))
      unavailable = false
      latestOperation = undefined
      trials = undefined
      await recoveryReport(
        page,
        sections,
        freezeMotion,
        runAxe,
        layout,
        theme,
        (value) => {
          unavailable = value
        },
        (time) => {
          jobs[1] = { ...jobs[1], time }
        },
      )

      page.on('download', onDownload)
      // Empty Restore tab: the empty state explains what a restore point is and
      // where to create one, instead of leaving a dead end.
      unavailable = false
      jobs = []
      latestOperation = undefined
      trials = undefined
      await page.goto(fixture)
      await freezeMotion(page)
      await sections.getByRole('button', { name: 'Restore', exact: true }).click()
      await expect(page.getByText('Run a backup to create your first restore point.')).toBeVisible()
      await expect(
        page.getByText(
          'A restore point is a saved version of your files that you can restore later.',
        ),
      ).toBeVisible()
      await expect(page.getByText('Create one from the Overview tab.')).toBeVisible()
      await expect(
        page.getByText('Create a backup before exporting recovery instructions.'),
      ).toBeVisible()
      await expect(page.getByLabel('Backup date')).toHaveCount(0)
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/restore-empty-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      const firstPoint = page.getByText('Run a backup to create your first restore point.')
      const lastKnown = page.getByText('No restore points are listed in the last known history.')
      const assertBlockedEmpty = async (reason, state) => {
        await expect(lastKnown).toBeVisible()
        await expect(page.getByText(reason)).toBeVisible()
        await expect(firstPoint).toHaveCount(0)
        await expect(page.getByText('Create one from the Overview tab.')).toHaveCount(0)
        await expect(
          page.getByText(
            'Recovery instructions will be available after a restore point is confirmed.',
          ),
        ).toBeVisible()
        await expect(page.getByLabel('Backup date')).toHaveCount(0)
        await runAxe(page)
        if (screenshots)
          await page.screenshot({
            path: `${screenshots}/restore-empty-${state}-${layout}-${theme}.png`,
            animations: 'disabled',
          })
      }

      // Keep the same open Restore tab across failed/cached, unknown, busy and recovered reads.
      unavailable = true
      await expect(page.getByRole('alert')).toContainText('Backup is unavailable')
      await assertBlockedEmpty(
        'Wait for Backup to confirm the repository is available.',
        'unavailable',
      )
      unavailable = false
      latestOperation = { kind: 'backup', status: 'unknown' }
      await expect(page.getByRole('alert')).toHaveCount(0)
      await assertBlockedEmpty('Wait for Backup to confirm the repository is available.', 'unknown')
      latestOperation = { kind: 'backup', status: 'running' }
      await assertBlockedEmpty('Wait for the current operation to finish.', 'running')
      latestOperation = undefined
      await expect(firstPoint).toBeVisible()
      await expect(lastKnown).toHaveCount(0)
      await expect(
        page.getByText('Create a backup before exporting recovery instructions.'),
      ).toBeVisible()

      // A selected restore point that has not been tested: the trial is explained
      // as optional and the download stays available without one.
      jobs = [confirmed]
      latestOperation = { kind: 'backup', status: 'succeeded', startedAt: confirmed.time }
      trials = undefined
      await page.reload()
      await freezeMotion(page)
      await sections.getByRole('button', { name: 'Restore', exact: true }).click()
      const select = page.getByLabel('Backup date')
      const handoff = page.getByRole('button', { name: 'Go to recovery kit for this snapshot' })
      await select.selectOption('snap-old')
      await expect(page.getByText('This version has not been tested.')).toBeVisible()
      await expect(handoff).toHaveCount(0)
      const help = page.getByText('Optional check · How it works')
      await help.press('Enter')
      await expect(
        page.getByText(
          'A trial restore is an optional check. Downloading a copy does not require one.',
        ),
      ).toBeVisible()
      await expect(page.getByText('Reads and checks the folder archive')).toBeVisible()
      await expect(page.getByText('The source stays in place.')).toBeVisible()
      await expect(page.getByRole('region', { name: 'Snapshot contents' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Download notes.txt' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Download folder archive' })).toBeVisible()
      const recoveryKit = page.getByRole('region', { name: 'Recovery kit' })
      await expect(
        recoveryKit.getByText('Selected date · Instructions only, no files or password.'),
      ).toBeVisible()
      await expect(recoveryKit.getByText('Keep separately from this guide')).toBeVisible()
      await expect(
        recoveryKit.getByText('Keep a complete copy of the backup repository outside this NAS.'),
      ).toBeVisible()
      await expect(recoveryKit.getByText('Recovery password', { exact: true })).toBeVisible()
      await expect(recoveryKit.getByText('External recovery not verified')).toBeVisible()
      await recoveryKit.getByText('What the guide cannot verify').press('Enter')
      await expect(recoveryKit.getByText('It does not export the repository.')).toBeVisible()
      const instructions = recoveryKit.getByRole('link', { name: 'Download recovery instructions' })
      await expect(instructions).toBeVisible()
      await expect(instructions).toHaveAttribute(
        'href',
        '/api/apps/backup/recovery-kit?snapshot=snap-old&plan=fixture-plan',
      )
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/restore-untested-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      await instructions.scrollIntoViewIfNeeded()
      await expect(instructions).toBeInViewport({ ratio: 1 })

      // A selected restore point with a passed trial: the timestamp is labelled as
      // the attempt start and the result is scoped to this server.
      jobs = [confirmed]
      latestOperation = { kind: 'backup', status: 'succeeded', startedAt: confirmed.time }
      jobs.push({ ...confirmed, time: '2026-10-31T09:00:00Z', snapshot: 'snap-other' })
      trials = [passedTrial]
      await page.reload()
      await freezeMotion(page)
      await sections.getByRole('button', { name: 'Restore', exact: true }).click()
      await page.getByLabel('Backup date').selectOption('snap-old')
      await expect(page.getByText(/Latest trial for this version: Passed · Started/)).toBeVisible()
      await expect(page.locator('time[datetime="2026-11-02T09:00:00Z"]')).toBeVisible()
      await expect(
        page.getByText(
          /^Trial restore passed. Read 3,072 bytes and checked the archive structure: 1 file, 2 folders\./,
        ),
      ).toBeVisible()
      await expect(page.getByText('Results apply to this server.')).toBeVisible()
      await expect(
        page.getByText(/Readability and archive structure only. SHA-256 not checked/),
      ).toBeVisible()
      await expect(handoff).toBeVisible()
      await handoff.focus()
      await page.keyboard.press('Enter')
      await expect(recoveryKit).toBeFocused()
      assert.equal(
        await recoveryKit.evaluate((kit) => {
          const root = kit.getRootNode()
          return root instanceof globalThis.ShadowRoot && root.activeElement === kit
        }),
        true,
      )
      await expect(select).toHaveValue('snap-old')
      await expect(instructions).toHaveAttribute(
        'href',
        '/api/apps/backup/recovery-kit?snapshot=snap-old&plan=fixture-plan',
      )

      await help.press('Enter')
      await expect(
        page.getByText(
          'A trial restore is an optional check. Downloading a copy does not require one.',
        ),
      ).toBeVisible()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/restore-trial-passed-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      await instructions.scrollIntoViewIfNeeded()
      await expect(instructions).toBeInViewport({ ratio: 1 })
      const runTrial = page.getByRole('button', { name: 'Run trial restore' })
      trialResponse = { status: 409, contentType: 'text/plain', body: 'Repository is busy.' }
      await runTrial.press('Enter')
      await expect(page.getByRole('alert')).toContainText('Repository is busy.')
      await expect(page.getByText(/Latest trial for this version: Passed/)).toHaveCount(0)
      await expect(page.getByText(/^Trial restore passed/)).toHaveCount(0)
      await expect(page.getByText(/Saved trial for this version: Passed/)).toBeVisible()
      await expect(page.getByText(/This trial result could not be confirmed/)).toBeVisible()
      await expect(page.locator('time[datetime="2026-11-02T09:00:00Z"]')).toBeVisible()
      await expect(handoff).toHaveCount(0)
      await expect(runTrial).toBeFocused()

      trialResponse = 'offline'
      await runTrial.press('Enter')
      await expect(page.getByRole('alert')).toContainText(
        'This trial result could not be confirmed',
      )
      await expect(handoff).toHaveCount(0)
      const delayedAttempt = { snapshot: 'snap-old', time: '2026-11-02T10:00:00Z' }
      trials = [{ ...delayedAttempt, status: 'interrupted' }]
      const { promise: stateStarted, resolve: markStateStarted } = Promise.withResolvers()
      const { promise: releaseState, resolve: finishState } = Promise.withResolvers()
      holdState = () => {
        markStateStarted()
        return releaseState
      }
      await stateStarted
      trialResponse = { json: { ...passedTrial.result, bytes: 4096 } }
      await runTrial.press('Enter')
      await expect(page.getByText(/^Trial restore passed. Read 4,096 bytes/)).toBeVisible()
      await expect(page.getByText(/Response received/)).toBeVisible()
      await expect(handoff).toBeVisible()
      finishState()
      await expect(page.getByText(/Saved trial for this version: Interrupted/)).toBeVisible()
      await expect(page.getByText(/^Trial restore passed. Read 4,096 bytes/)).toBeVisible()
      await expect(handoff).toBeVisible()
      const newerTrial = { snapshot: 'snap-old', time: '2026-11-03T09:00:00Z' }
      trials = [{ ...newerTrial, status: 'running' }]
      await expect(page.getByText(/Latest trial for this version: In progress/)).toBeVisible()
      await expect(page.getByText(/^Trial restore passed/)).toHaveCount(0)
      await expect(handoff).toHaveCount(0)
      const stateResponse = (response) =>
        new URL(response.url()).pathname === '/api/apps/backup/state' &&
        !new URL(response.url()).searchParams.has('plans')
      const emptyRead = page.waitForResponse(stateResponse)
      trials = []
      await emptyRead
      await expect(
        page.getByText('Current trial success is not confirmed.', { exact: false }),
      ).toBeVisible()
      const oldRead = page.waitForResponse(stateResponse)
      trials = [passedTrial]
      await oldRead
      // Wait through the next poll so the prior response has been applied.
      await page.waitForResponse(stateResponse)
      await expect(page.getByText(/^Trial restore passed/)).toHaveCount(0)
      await expect(handoff).toHaveCount(0)

      trials = [{ ...newerTrial, status: 'succeeded', result: { folder: true } }]
      await expect(
        page.getByText(/Latest trial for this version: Result not confirmed/),
      ).toBeVisible()
      await expect(page.locator('time[datetime="2026-11-03T09:00:00Z"]')).toBeVisible()
      await expect(page.getByText(/Latest trial for this version: Passed/)).toHaveCount(0)
      await expect(page.getByText(/^Trial restore passed/)).toHaveCount(0)
      await expect(handoff).toHaveCount(0)

      trials = [
        {
          ...newerTrial,
          status: 'succeeded',
          result: { ...passedTrial.result, bytes: 4608, contentVerified: true },
        },
      ]
      await expect(page.getByText(/^Trial restore passed. Read 4,608 bytes/)).toBeVisible()
      await expect(handoff).toBeVisible()
      const match = page.getByText(/SHA-256 matches the original backup/)
      await expect(match).toBeVisible()
      await match.scrollIntoViewIfNeeded()
      if (screenshots)
        await page.screenshot({ path: `${screenshots}/checksum-${layout}-${theme}.png` })
      assert.equal(trialRequests, 3, 'polling must restore the action without another trial POST')
      assert.deepEqual(downloads, [], 'confirmed polling must not start a download')

      // A failed plan poll must survive section navigation as historical evidence only.
      const verifiedTrial = trials[0]
      await sections.getByRole('button', { name: 'Activity', exact: true }).click()
      unavailable = true
      await expect(page.getByRole('alert')).toContainText('Backup is unavailable')
      await sections.getByRole('button', { name: 'Restore', exact: true }).click()
      await expect(select).toHaveValue('snap-old')
      const stale = page.getByText(/Current trial status is unknown/)
      await expect(stale).toContainText('Last known trial for this version: Passed')
      await expect(stale).toContainText('SHA-256 matched at that time')
      await expect(match).toHaveCount(0)
      await expect(page.getByText(/Latest trial for this version/)).toHaveCount(0)
      await expect(runTrial).toBeDisabled()
      await expect(handoff).toHaveCount(0)
      await stale.scrollIntoViewIfNeeded()
      if (screenshots)
        await page.screenshot({ path: `${screenshots}/historical-${layout}-${theme}.png` })
      await runAxe(page)
      latestOperation = { kind: 'backup', status: 'unknown' }
      unavailable = false
      await expect(page.getByRole('alert')).toHaveCount(0)
      await expect(stale).toBeVisible()
      await expect(match).toHaveCount(0)
      latestOperation = { kind: 'backup', status: 'succeeded', startedAt: confirmed.time }
      trials = [
        { snapshot: 'snap-old', time: '2026-11-04T09:00:00Z', status: 'failed' },
        verifiedTrial,
      ]
      await expect(page.getByText(/Latest trial for this version: Failed/)).toBeVisible()
      await expect(stale).toHaveCount(0)
      await expect(match).toHaveCount(0)
      trials = [{ ...verifiedTrial, time: '2026-11-05T09:00:00Z' }, ...trials]
      await expect(match).toBeVisible()
      await expect(runTrial).toBeEnabled()
      assert.equal(trialRequests, 3, 'read-only recovery must not repeat a trial')

      for (const invalid of [
        { folder: true, bytes: 2048, files: 1 },
        { ...passedTrial.result, folder: 'true' },
        { ...passedTrial.result, bytes: -1 },
        { ...passedTrial.result, files: 1.5 },
        { ...passedTrial.result, directories: '2' },
      ]) {
        trialResponse = { json: invalid }
        await runTrial.press('Enter')
        await expect(page.getByRole('alert')).toContainText('did not return a valid trial result')
        await expect(page.getByText(/Saved trial for this version: Passed/)).toBeVisible()
        await expect(page.locator('time[datetime="2026-11-05T09:00:00Z"]')).toBeVisible()
        await expect(page.getByText(/^Trial restore passed/)).toHaveCount(0)
        await expect(handoff).toHaveCount(0)
        await expect(runTrial).toBeFocused()
      }

      trialResponse = { json: { ...passedTrial.result, bytes: 5120, contentVerified: false } }
      await runTrial.press('Enter')
      await expect(page.getByText(/^Trial restore passed. Read 5,120 bytes/)).toBeVisible()

      await expect(handoff).toBeVisible()
      await expect(runTrial).toBeFocused()
      trialResponse = { status: 409, contentType: 'text/plain', body: 'Repository is busy.' }
      await runTrial.press('Enter')
      await expect(page.getByRole('alert')).toContainText('Repository is busy.')
      await expect(page.getByText(/^Trial restore passed/)).toHaveCount(0)
      assert.equal(trialRequests, 10)
      trialResponse = {
        status: 422,
        contentType: 'text/plain',
        body: 'restored content does not match the backup checksum',
      }
      await runTrial.press('Enter')
      await expect(page.getByRole('alert')).toContainText(
        'Trial restore failed. restored content does not match the backup checksum',
      )
      await expect(handoff).toHaveCount(0)
      await expect(runTrial).toBeFocused()
      assert.equal(trialRequests, 11)
      await select.selectOption('snap-other')
      await expect(page.getByText(/This trial result could not be confirmed/)).toHaveCount(0)
      await expect(handoff).toHaveCount(0)
      await expect(instructions).toHaveAttribute('href', /snapshot=snap-other/)
      await page.getByRole('button', { name: 'Restore readiness' }).press('Enter')
      const readiness = page.getByRole('region', { name: 'Restore readiness' })
      await expect(readiness.getByText(/SHA-256 matches the original backup/)).toBeVisible()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({ path: `${screenshots}/readiness-${layout}-${theme}.png` })
      trials = [passedTrial]
      await expect(readiness.getByText(/SHA-256 not checked/)).toBeVisible()
      await expect(readiness.getByText(/SHA-256 matches/)).toHaveCount(0)
      assert.deepEqual(downloads, [], 'handoff must not start a download')
      await page.reload()
      await freezeMotion(page)
      await sections.getByRole('button', { name: 'Restore', exact: true }).press('Enter')
      await select.selectOption('snap-old')
      const notes = page.getByRole('checkbox', { name: 'notes.txt' })
      const archive = page.getByRole('link', { name: 'Download selected files' })
      await notes.press('Space')
      await expect(notes).toBeChecked()
      await page.getByRole('button', { name: 'scans', exact: true }).press('Enter')
      await page.getByRole('checkbox', { name: 'front & back.jpg' }).press('Space')
      await page.getByRole('checkbox', { name: 'large.jpg' }).press('Space')
      await expect(page.getByRole('alert')).toContainText('8 MiB')
      await expect(page.getByRole('checkbox', { name: 'large.jpg' })).not.toBeChecked()
      await page.getByRole('button', { name: 'Up one folder' }).press('Enter')
      await expect(notes).toBeChecked()
      await notes.press('Space')
      await notes.press('Space')
      await page.getByText('Selected: 2 · 1,512 bytes').press('Enter')
      await expect(page.getByText('scans/front & back.jpg', { exact: true })).toBeVisible()
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await expect(archive).toBeFocused()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({ path: screenshots + '/selection-' + layout + '-' + theme + '.png' })
      assert.deepEqual(selections, [])
      const download = page.waitForEvent('download')
      await page.keyboard.press('Enter')
      assert.equal((await download).suggestedFilename(), 'selected-files.tar')
      assert.deepEqual(selections, [
        [
          'GET',
          ['snapshot', 'snap-old'],
          ['plan', 'fixture-plan'],
          ['file', '.'],
          ['pick', 'scans/front & back.jpg'],
          ['pick', 'notes.txt'],
        ],
      ])
      await select.selectOption('snap-other')
      await expect(notes).not.toBeChecked()
      await expect(archive).toHaveCount(0)
      const contents = page.getByRole('heading', { name: 'Snapshot contents' })
      await notes.press('Space')
      await page.getByText('Selected: 1 · 12 bytes').press('Enter')
      await page.getByRole('button', { name: 'Remove notes.txt' }).press('Enter')
      await expect(contents).toBeFocused()
      await expect(archive).toHaveCount(0)
      await page.getByRole('button', { name: 'scans', exact: true }).press('Enter')
      const checkbox = (name) => page.getByRole('checkbox', { name, exact: true })
      await checkbox('K.txt').press('Space')
      await checkbox('K.txt').press('Space')
      await expect(checkbox('K.txt')).not.toBeChecked()
      await expect(page.getByRole('alert')).toContainText('conflicting names')
      await checkbox('Kxtxt').press('Space')
      await expect(checkbox('Kxtxt')).toBeChecked()
      await page.getByRole('button', { name: 'Clear selection' }).press('Enter')
      await expect(contents).toBeFocused()
      await expect(archive).toHaveCount(0)
      assert.equal(downloads.length, 1)
      await restoreCopy(page, fixture, sections, runAxe, screenshots, layout, theme)
      assert.equal(downloads.length, 1)
      assert.deepEqual(unexpected, [], 'unexpected requests were made')
      console.log(layout, theme, 'PASS')
      await context.close()
    }
  }
} finally {
  await browser.close()
}
