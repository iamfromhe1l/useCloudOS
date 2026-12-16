// Local synthetic browser test for the ordinary household first-protection
// journey: add a plan, confirm the destination, run the first backup, and check
// the optional trial restore. Run from the repository root after building
// @usecloud/backup. Only synthetic fixtures are served; no real backup, restore
// or download is performed against user data.
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { chromium, expect } from '@playwright/test'

const app = 'apps/backup/frontend'
const fixture = 'http://backup.test'
const dist = new Set(await readdir(app + '/dist'))
const browser = await chromium.launch({ executablePath: process.env.USECLOUD_CHROMIUM })

// The plan the household user creates. Sources are paths relative to shared
// storage, matching the Backup plan contract.
const source = 'household-photos'
const planName = 'Family photos'
// A 26-character plan id in the backend's [A-Z2-7] alphabet.
const createdId = 'ABCDEFGHIJKLMNOPQRSTUVWX23'
const snapshot = 'snap-first'
const olderSnapshot = 'snap-older'
const confirmedTime = '2026-12-01T09:00:00Z'
const trialTime = '2026-12-01T10:00:00Z'
const trialResult = { bytes: 2048, folder: true, files: 2, directories: 1 }

// The synthetic fixture state. Each scenario mutates these flags; the route
// handler derives the served responses from them.
let mediaConfigured = false
let createFails = false
let backupDone = false
let trialDone = false
let scheduleDone = false
let stateFails = false
let savedPlan
let unknown = false
let scheduleError = ''
let paused = false
const unexpected = []

function planState() {
  const base = {
    ...savedPlan,
    ...(unknown && { latestOperation: { kind: 'backup', status: 'unknown' } }),
    scheduleError,
    mediaConfigured,
    jobs: [],
  }
  if (!backupDone) return base
  const jobs = [
    { kind: 'backup', status: 'succeeded', time: confirmedTime, snapshot },
    { kind: 'backup', status: 'succeeded', time: '2026-11-30T09:00:00Z', snapshot: olderSnapshot },
  ]
  const trials = trialDone
    ? [
        {
          snapshot,
          status: 'succeeded',
          time: trialTime,
          result: trialResult,
        },
      ]
    : undefined
  return {
    ...base,
    jobs,
    latestOperation: { kind: 'backup', status: 'succeeded', startedAt: confirmedTime },
    trials: [
      ...(trials ?? []),
      {
        snapshot: olderSnapshot,
        status: 'succeeded',
        time: '2026-11-30T10:00:00Z',
        result: { bytes: 512, folder: true, files: 1, directories: 0 },
      },
    ],
    ...(scheduleDone && { schedule: { cadence: 'daily', paused, next: '2026-12-02T09:00:00Z' } }),
  }
}

async function runAxe(page) {
  // Settle any in-flight transition first so axe samples the colors a user
  // actually sees rather than interpolated mid-transition values.
  await waitForMotionSettled(page)
  await page.evaluate(() => globalThis.document.fonts.ready)
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual(
    [],
  )
  expect(
    await page.evaluate(
      () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth,
    ),
  ).toBe(true)
}

// Interactive controls animate background-color/color/opacity for
// duration-motion-short (150ms) when their state changes — for example the
// pressed section tab, or a primary button entering :hover when a re-render
// leaves the pointer over it after a click. An axe snapshot taken mid-transition
// would measure interpolated colors rather than the settled state a user sees,
// so motion is awaited until it settles instead of being disabled globally.
// Animations inside the open shadow root are included via the subtree option.
async function waitForMotionSettled(page) {
  await page.evaluate(async () => {
    const nextFrame = () => new Promise((resolve) => globalThis.requestAnimationFrame(resolve))
    const deadline = globalThis.performance.now() + 1000
    let observed = false
    let idle = 0
    while (globalThis.performance.now() < deadline) {
      const animations = globalThis.document.getAnimations({ subtree: true })
      if (animations.length > 0) {
        observed = true
        idle = 0
        // A transition begins on the frame after a state change, so motion is
        // only treated as settled once something has been observed and nothing
        // is still running.
        if (observed && animations.every((a) => a.playState !== 'running')) break
      } else if (++idle >= 5) {
        // Nothing is animating; stop waiting once several frames confirm it.
        break
      }
      await nextFrame()
    }
  })
}

let passed = 0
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
      await page.route('**/*', async (route) => {
        const request = route.request()
        const url = new URL(request.url())
        if (url.origin !== fixture) {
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
            json: { plans: [], mediaConfigured },
          })
        if (
          url.pathname === '/api/apps/backup/plan' &&
          url.searchParams.get('create') === '1' &&
          request.method() === 'POST'
        ) {
          savedPlan = request.postDataJSON()
          if (createFails)
            return route.fulfill({
              status: 400,
              contentType: 'text/plain',
              body: 'That folder path was not found in shared storage.',
            })
          backupDone = false
          trialDone = false
          scheduleDone = false
          return route.fulfill({
            status: 201,
            json: { id: createdId, ...savedPlan },
          })
        }
        if (
          url.pathname === '/api/apps/backup/plan' &&
          url.searchParams.get('schedule') === '1' &&
          request.method() === 'POST'
        ) {
          scheduleDone = true
          return route.fulfill({ status: 204 })
        }
        if (url.pathname === '/api/apps/backup/backup' && request.method() === 'POST') {
          backupDone = true
          return route.fulfill({ status: 204 })
        }
        if (
          url.pathname === '/api/apps/backup/restore' &&
          url.searchParams.has('trial') &&
          request.method() === 'POST'
        ) {
          assert.equal(url.searchParams.get('snapshot'), snapshot)
          trialDone = true
          return route.fulfill({ json: trialResult })
        }
        if (
          url.pathname === '/api/apps/backup/restore' &&
          url.searchParams.has('browse') &&
          request.method() === 'GET'
        )
          return route.fulfill({
            json: {
              entries: [
                { name: 'beach.txt', directory: false, size: 24 },
                { name: 'scans', directory: true, size: 0 },
              ],
            },
          })
        if (
          url.pathname === '/api/apps/backup/state' &&
          url.searchParams.get('plan') === createdId
        ) {
          if (stateFails)
            return route.fulfill({
              status: 500,
              contentType: 'text/plain',
              body: 'Backup state is unavailable.',
            })
          return route.fulfill({ json: planState() })
        }
        unexpected.push(request.method() + ' ' + url.pathname)
        return route.abort()
      })

      const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS
      const sections = page.getByRole('navigation', { name: 'Backup sections' })
      const steps = page.getByRole('region', { name: 'First protection steps' })

      async function openShortcut(section) {
        const shortcut = steps.getByRole('button', { name: 'Open ' + section })
        for (let i = 0; i < 15 && !(await shortcut.evaluate((el) => el.matches(':focus'))); i++)
          await page.keyboard.press('Tab')
        await expect(shortcut).toBeFocused()
        await page.keyboard.press('Enter')
        const selected = sections.getByRole('button', { name: section, exact: true })
        await expect(selected).toBeFocused()
        await expect(selected).toHaveAttribute('aria-pressed', 'true')
      }
      async function evidence(state) {
        await steps.scrollIntoViewIfNeeded()
        await runAxe(page)
        if (screenshots)
          await page.screenshot({
            path: `${screenshots}/${state}-${layout}-${theme}.png`,
            animations: 'disabled',
          })
      }

      // No plans and no backup drive: the setup form states the destination is
      // App storage instead of leaving it unexplained.
      mediaConfigured = false
      createFails = false
      backupDone = false
      trialDone = false
      scheduleDone = false
      await page.goto(fixture)
      await expect(page.getByRole('heading', { name: 'Set up Backup' })).toBeVisible()
      await expect(page.getByText('App storage', { exact: true })).toBeVisible()
      await expect(
        page.getByText(
          'No backup drive is configured, so the encrypted repository stays in App storage on this server.',
        ),
      ).toBeVisible()
      await expect(page.getByRole('combobox', { name: 'Destination' })).toHaveCount(0)
      await expect(page.getByText('Configured backup drive')).toHaveCount(0)
      // The path is relative to shared storage; the form says so with an example
      // instead of leaving the convention implicit.
      await expect(
        page.getByText(
          'The path is relative to shared storage. For example, Documents/report.pdf is the report.pdf file inside shared storage.',
        ),
      ).toBeVisible()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/setup-no-media-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // With a backup drive configured the destination becomes an explicit
      // choice between App storage and the configured drive.
      mediaConfigured = true
      await page.reload()
      await expect(page.getByRole('heading', { name: 'Set up Backup' })).toBeVisible()
      const destination = page.getByRole('combobox', { name: 'Destination' })
      await expect(destination).toBeVisible()
      await expect(destination).toHaveValue('local')
      await expect(destination.locator('option', { hasText: 'App storage' })).toHaveCount(1)
      await expect(
        destination.locator('option', { hasText: 'Configured backup drive' }),
      ).toHaveCount(1)
      await expect(page.getByText('No backup drive is configured')).toHaveCount(0)
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/setup-media-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // The destination choice explains what each option means, so the local
      // repository and the dedicated drive are not bare labels.
      await expect(
        page.getByText('App storage keeps the encrypted copy on this server.'),
      ).toBeVisible()
      await destination.selectOption('media')
      await expect(
        page.getByText(
          'The configured backup drive is a dedicated drive you can reconnect later; the encrypted copy is stored on it.',
        ),
      ).toBeVisible()
      await destination.selectOption('local')
      await expect(
        page.getByText('App storage keeps the encrypted copy on this server.'),
      ).toBeVisible()
      // The folder-path helper matches the selected source type.
      await page.getByLabel('Source type').selectOption('directory')
      await expect(
        page.getByText(
          'The path is relative to shared storage. For example, Documents/Projects is the Projects folder inside shared storage.',
        ),
      ).toBeVisible()
      // The live preview confirms the entered target and destination before saving.
      await page.getByLabel('Folder path within shared storage').fill(source)
      await expect(page.getByText('Will protect')).toBeVisible()
      await expect(page.getByText(`Folder ${source} in App storage`)).toBeVisible()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/setup-preview-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // A rejected path keeps the user on the form with the reason, so the plan
      // is not silently created.
      createFails = true
      await page.getByLabel('Plan name (optional)').fill(planName)
      await page.getByLabel('Source type').selectOption('directory')
      await page.getByLabel('Folder path within shared storage').fill(source)
      await page.getByRole('button', { name: 'Save backup plan' }).click()
      await expect(page.getByRole('alert')).toContainText('That folder path was not found')
      await expect(page.getByRole('heading', { name: 'Set up Backup' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Save backup plan' })).toBeEnabled()

      // The accepted plan lands on the first-backup overview, ready to run.
      assert.deepEqual(savedPlan, {
        name: planName,
        source,
        sourceKind: 'directory',
        destination: 'local',
      })
      createFails = false
      const media = theme === 'dark'
      const path = media ? '  household  photos ' : source
      if (media) {
        await destination.selectOption('media')
        await page.getByLabel('Folder path within shared storage').fill(path)
        const preview = page.getByText('Will protect').locator('..').locator('p')
        assert.equal(
          await preview.textContent(),
          'Folder ' + path + ' on the configured backup drive',
        )
        if (screenshots)
          await page.screenshot({
            path: `${screenshots}/media-${layout}-${theme}.png`,
            animations: 'disabled',
          })
      }
      await page.getByRole('button', { name: 'Save backup plan' }).click()
      await expect(page.getByRole('heading', { name: 'Ready for the first backup' })).toBeVisible()
      await expect(
        page.getByText('Back up your files once to create your first restore point.'),
      ).toBeVisible()
      await expect(page.getByText('No backup yet')).toBeVisible()
      assert.deepEqual(savedPlan, {
        name: planName,
        source: path,
        sourceKind: 'directory',
        destination: media ? 'media' : 'local',
      })
      await expect(
        page.getByText(media ? 'Configured backup drive' : 'App storage', { exact: true }),
      ).toBeVisible()
      const backup = page.getByRole('button', { name: 'Back up now' })
      await expect(backup).toBeVisible()
      await expect(backup).toBeEnabled()
      await expect(page.getByText('Tested restore', { exact: true })).toHaveCount(0)
      // The first-plan checklist orients the journey with honest states: the plan
      // exists, but no backup, trial or schedule has run yet.
      await expect(steps).toBeVisible()
      await expect(steps.getByRole('listitem').filter({ hasText: 'Plan created' })).toContainText(
        'Done',
      )
      await expect(steps.getByRole('listitem').filter({ hasText: 'First backup' })).toContainText(
        'Not yet',
      )
      await expect(steps.getByRole('listitem').filter({ hasText: 'Restore check' })).toContainText(
        'Not yet',
      )
      await expect(
        steps.getByRole('listitem').filter({ hasText: 'Regular backups' }),
      ).toContainText('Not yet')
      await expect(
        steps.getByText('Run your first backup to create a restore point.'),
      ).toBeVisible()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/first-backup-ready-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      stateFails = true
      await expect(steps.getByText('Last known: not yet', { exact: true })).toHaveCount(2)
      await expect(backup).toBeDisabled()
      await evidence('stale-empty')
      unknown = true
      stateFails = false
      await expect(
        steps.getByText('Wait for Backup to confirm the repository is available.'),
      ).toBeVisible()
      await expect(steps.getByText(/Run your first backup/)).toHaveCount(0)
      await expect(backup).toBeDisabled()
      await evidence('unknown-operation')
      unknown = false
      await expect(backup).toBeEnabled()

      // The first backup confirms a restore point but is not yet a tested
      // restore, so the overview keeps the trial explicitly unverified.
      await backup.click()
      await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
      await expect(page.getByText('Last confirmed backup')).toBeVisible()
      // The confirmed-backup timestamp is the time following its label; the
      // last-attempt row reuses the same datetime, so scope to the panel.
      await expect(
        page
          .getByText('Last confirmed backup', { exact: true })
          .locator('xpath=following-sibling::time'),
      ).toHaveAttribute('datetime', new Date(confirmedTime).toISOString())
      await expect(page.getByText('Tested restore', { exact: true })).toBeVisible()
      await expect(page.getByText('Not verified yet')).toBeVisible()
      await expect(page.getByText('Trial passed', { exact: true })).toHaveCount(0)
      await expect(backup).toBeEnabled()
      // The checklist now reports the confirmed copy but keeps the trial and the
      // schedule honestly unconfirmed, and points to the optional trial restore.
      await expect(steps.getByRole('listitem').filter({ hasText: 'First backup' })).toContainText(
        'Done',
      )
      await expect(steps.getByRole('listitem').filter({ hasText: 'Restore check' })).toContainText(
        'Not yet',
      )
      await expect(steps.getByText('Check this stored version with a trial restore.')).toBeVisible()
      await expect(steps.getByRole('button', { name: 'Open Restore' })).toBeVisible()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/first-backup-confirmed-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // The optional trial restore runs through the existing control and reports
      // a passed check scoped to this server.
      // An older date may already be selected and tested. Follow the checklist
      // from Overview and verify it opens the same version that Overview describes.
      await sections.getByRole('button', { name: 'Restore', exact: true }).click()
      const date = page.getByLabel('Backup date')
      await date.selectOption(olderSnapshot)
      await expect(page.getByText(/^Latest trial for this version: Passed/)).toBeVisible()
      await sections.getByRole('button', { name: 'Overview', exact: true }).click()
      await openShortcut('Restore')
      await waitForMotionSettled(page)
      await expect(date).toHaveValue(snapshot)
      if (screenshots && layout === 'desktop' && theme === 'dark')
        await page.screenshot({
          path: `${screenshots}/latest-restore-selected-desktop-dark.png`,
          animations: 'disabled',
        })
      await expect(page.getByText('This version has not been tested.')).toBeVisible()
      await expect(page.getByRole('region', { name: 'Snapshot contents' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Download beach.txt' })).toBeVisible()
      const trial = page.getByRole('button', { name: 'Run trial restore' })
      await expect(trial).toBeEnabled()
      await trial.click()
      await expect(page.getByText(/^Trial restore passed\. Read 2,048 bytes/)).toBeVisible()
      await expect(page.getByText('Results apply to this server.')).toBeVisible()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/trial-passed-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // Back on the overview, the confirmed copy and the passed trial are
      // reported truthfully and distinctly.
      await sections.getByRole('button', { name: 'Overview', exact: true }).click()
      await waitForMotionSettled(page)
      await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
      await expect(page.getByText('Tested restore', { exact: true })).toBeVisible()
      await expect(page.getByText('Trial passed', { exact: true })).toBeVisible()
      await expect(page.getByText('Not verified yet')).toHaveCount(0)
      await expect(
        page.getByText('could be read on this server at the time of the test'),
      ).toBeVisible()
      // The checklist reports the passed trial but keeps regular protection
      // unconfirmed until a schedule is actually saved.
      await expect(steps.getByRole('listitem').filter({ hasText: 'Restore check' })).toContainText(
        'Done',
      )
      await expect(
        steps.getByRole('listitem').filter({ hasText: 'Regular backups' }),
      ).toContainText('Not yet')
      await expect(
        steps.getByText('Set a regular backup schedule to keep copies current.'),
      ).toBeVisible()
      await expect(steps.getByRole('button', { name: 'Open Settings' })).toBeVisible()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-trial-passed-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // Regular protection is configured through the existing schedule control.
      // The checklist reports the schedule as scheduled, not as completed
      // protection, and states the confirmed facts without a guarantee.
      await openShortcut('Settings')
      await waitForMotionSettled(page)
      await page.getByLabel('Backup frequency').selectOption('daily')
      await page.getByRole('button', { name: 'Save schedule' }).click()
      await expect(page.getByText('Next scheduled backup:')).toBeVisible()
      await sections.getByRole('button', { name: 'Overview', exact: true }).click()
      await waitForMotionSettled(page)
      await expect(
        steps.getByRole('listitem').filter({ hasText: 'Regular backups' }),
      ).toContainText('Scheduled')
      await expect(
        steps.getByText(
          'Your last copy and restore check passed, and regular backups are scheduled.',
        ),
      ).toBeVisible()
      await expect(steps.getByText('regularly protected')).toHaveCount(0)
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/regular-protection-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      scheduleError = 'The scheduler could not read the next run.'
      await expect(steps.getByText('Schedule error')).toBeVisible()
      await expect(steps.getByText(/regular backups are scheduled/)).toHaveCount(0)
      await evidence('schedule-error')
      paused = true
      scheduleError = ''
      await expect(steps.getByText('Paused', { exact: true })).toBeVisible()
      await expect(steps.getByRole('button', { name: 'Open Settings' })).toBeVisible()
      paused = false
      await expect(steps.getByText(/regular backups are scheduled/)).toBeVisible()

      // A held refresh failure must not present the last-known state as current:
      // completed steps become last known and the checklist stops claiming a
      // current success until the state is confirmed again.
      stateFails = true
      await expect(steps.getByText('Last known').first()).toBeVisible()
      await expect(
        steps.getByText('Current state is unconfirmed. Wait for Backup to confirm before acting.'),
      ).toBeVisible()
      await expect(
        steps.getByText(
          'Your last copy and restore check passed, and regular backups are scheduled.',
        ),
      ).toHaveCount(0)
      await waitForMotionSettled(page)
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/stale-state-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // Recovery: once the state read succeeds again the confirmed facts return
      // and the schedule is reported as scheduled once more.
      stateFails = false
      await expect(
        steps.getByText(
          'Your last copy and restore check passed, and regular backups are scheduled.',
        ),
      ).toBeVisible()
      await expect(steps.getByText('Last known')).toHaveCount(0)

      assert.deepEqual(unexpected, [], 'unexpected requests were made')
      passed++
      console.log(layout, theme, 'PASS')
      await context.close()
    }
  }
} finally {
  await browser.close()
}
console.log(passed + ' synthetic first-protection browser scenarios passed')
