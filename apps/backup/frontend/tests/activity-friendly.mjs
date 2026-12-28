// Local synthetic browser test. Run from repository root after building @usecloud/backup.
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { chromium, expect } from '@playwright/test'

import { reviewHistory } from './activity-review.mjs'

const app = 'apps/backup/frontend'
const fixture = 'http://backup.test'
const dist = new Set(await readdir(app + '/dist'))
const browser = await chromium.launch({ executablePath: process.env.USECLOUD_CHROMIUM })
const longError = 'FixtureError'.repeat(48)
const states = ['running', 'succeeded', 'failed', 'interrupted', 'cancelled', 'skipped']
const jobs = states.map((status, index) => ({
  kind: index === 1 ? 'check' : 'backup',
  status,
  time: '2026-12-04T' + String(18 - index).padStart(2, '0') + ':00:00Z',
  scheduled: index === 2 || index === 5,
  ...(index === 2 ? { error: 'Fixture operation did not complete.' } : {}),
}))

// The section tabs animate background-color/color for duration-motion-short
// (150ms) when the active tab changes. An axe snapshot taken mid-transition
// would measure interpolated colors rather than the settled state a user sees.
// Rather than disabling motion globally, wait for the pressed tab's transition
// to finish so the a11y check samples the settled colors. The app renders in an
// open shadow root, so the pressed tab is queried there.
async function waitForTabTransition(page) {
  await page.evaluate(async () => {
    const host = globalThis.document.querySelector('usecloud-backup-v0-16-0')
    const nav = host?.shadowRoot?.querySelector('nav[aria-label="Backup sections"]')
    const pressed = nav?.querySelector('button[aria-pressed="true"]')
    if (!pressed) return
    const nextFrame = () => new Promise((resolve) => globalThis.requestAnimationFrame(resolve))
    const deadline = globalThis.performance.now() + 1500
    let observed = false
    while (globalThis.performance.now() < deadline) {
      const animations = pressed.getAnimations()
      if (animations.length > 0) observed = true
      // The transition begins on the frame after the class change, so a single
      // getAnimations() read can be empty before it starts. Only treat the tab
      // as settled once a transition has been observed and none are running.
      if (observed && animations.every((a) => a.playState !== 'running')) break
      await nextFrame()
    }
  })
}

let passed = 0
try {
  for (const [viewport, width, height] of [
    ['compact', 390, 844],
    ['medium', 768, 1024],
    ['desktop', 1440, 900],
    ['large', 1920, 1080],
  ]) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme })
      const page = await context.newPage()
      let unavailable = false
      let history = []
      let latestStatus = 'running'
      const unexpected = []
      await page.route('**/*', async (route) => {
        const request = route.request()
        const url = new URL(request.url())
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
              plans: [{ id: 'fixture-plan', name: 'Fixture plan', source: 'fixture-folder' }],
              mediaConfigured: false,
            },
          })
        if (url.pathname === '/api/apps/backup/state') {
          if (unavailable) return route.fulfill({ status: 503, json: {} })
          return route.fulfill({
            json: {
              source: 'fixture-folder',
              sourceKind: 'directory',
              jobs: history,
              ...(history.length && latestStatus
                ? { latestOperation: { kind: 'backup', status: latestStatus } }
                : {}),
            },
          })
        }
        unexpected.push(request.method() + ' ' + url.pathname)
        return route.abort()
      })
      const capture = async (state) => {
        await page.evaluate(() => globalThis.document.fonts.ready)
        const violations = (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
          ['serious', 'critical'].includes(v.impact ?? ''),
        )
        assert.deepEqual(violations, [])
        assert.equal(
          await page.evaluate(
            () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth,
          ),
          true,
        )
        if (process.env.USECLOUD_ACTIVITY_EVIDENCE)
          await page.screenshot({
            path: resolve(
              process.env.USECLOUD_ACTIVITY_EVIDENCE,
              viewport + '-' + theme + '-' + state + '.png',
            ),
            animations: 'disabled',
          })
      }
      try {
        await page.goto(fixture)
        const tab = page.getByRole('button', { name: 'Activity', exact: true })
        await tab.focus()
        await page.keyboard.press('Enter')
        await waitForTabTransition(page)
        const activity = page.getByRole('region', { name: 'Activity', exact: true })
        await expect(activity.getByText(/No recorded attempts for this plan yet/)).toBeVisible()
        await capture('empty')
        unavailable = true
        await expect(activity.getByText(/No last known history is available yet/)).toBeVisible()
        await expect(activity.getByText(/No recorded attempts/)).toHaveCount(0)
        await expect(tab).toBeFocused()
        await capture('unavailable')
        history = jobs
        unavailable = false
        const list = activity.getByRole('list', { name: 'Recorded history' })
        await expect(list.getByRole('listitem')).toHaveCount(6)
        await expect(
          activity.getByRole('group', { name: 'Latest reported operation' }),
        ).toBeVisible()
        for (const [index, job] of jobs.entries()) {
          const row = list.getByRole('listitem').nth(index)
          await expect(row.getByText(job.status, { exact: true })).toBeVisible()
          await expect(row.locator('time')).toHaveAttribute('datetime', job.time)
        }
        await expect(list.getByText('Fixture operation did not complete.')).toBeVisible()
        await expect(list.getByText(/The operation was not run/)).toBeVisible()
        await expect(
          activity.getByText(/does not by itself confirm a tested restore/),
        ).toBeVisible()
        await capture('history')
        await list.getByRole('listitem').last().scrollIntoViewIfNeeded()
        await capture('history-end')
        await tab.scrollIntoViewIfNeeded()
        await tab.focus()
        unavailable = true
        await expect(activity.getByText(/Showing last known information/)).toBeVisible()
        await expect(list.getByRole('listitem')).toHaveCount(6)
        await expect(list.getByText('Last reported: running')).toBeVisible()
        await expect(tab).toBeFocused()
        await capture('stale')
        unavailable = false
        await expect(activity.getByText(/Showing last known information/)).toHaveCount(0)
        await expect(list.getByText('running', { exact: true })).toBeVisible()
        await expect(tab).toBeFocused()
        latestStatus = 'unknown'
        await expect(
          activity.getByRole('group', { name: 'Latest reported operation' }).getByRole('status'),
        ).toHaveText('Status unknown')
        await expect(list.getByText('Last reported: running')).toBeVisible()
        await expect(list.getByText('running', { exact: true })).toHaveCount(0)
        await expect(
          list.getByText('The operation has not finished.', { exact: true }),
        ).toHaveCount(0)
        await expect(activity.getByText(/Activity could not be refreshed/)).toHaveCount(0)
        await expect(tab).toBeFocused()
        await capture('unknown')
        if (viewport === 'compact') {
          history = jobs.map((job, index) => (index === 2 ? { ...job, error: longError } : job))
          const row = list.getByRole('listitem').nth(2)
          await expect(row.getByText(longError, { exact: true })).toBeVisible()
          await row.scrollIntoViewIfNeeded()
          await expect(row.getByText('failed', { exact: true })).toBeInViewport({ ratio: 1 })
          assert.equal(await row.evaluate((el) => el.scrollWidth <= el.clientWidth), true)
          await capture('long-error')
        }
        if (viewport === 'desktop' || viewport === 'compact') {
          latestStatus = 'running'
          history = Array.from({ length: 24 }, (_, index) => ({
            ...jobs[index % jobs.length],
            time: new Date(Date.parse(jobs[0].time) - index * 3600000)
              .toISOString()
              .replace('.000Z', 'Z'),
          }))
          await reviewHistory({
            page,
            activity,
            list,
            capture,
            setUnavailable: (value) => {
              unavailable = value
            },
            setLegacy: () => {
              latestStatus = undefined
            },
          })
        }
        assert.deepEqual(unexpected, [])
        passed++
        console.log(viewport, theme, 'passed')
      } finally {
        await context.close()
      }
    }
  }
} finally {
  await browser.close()
}
console.log(passed + ' synthetic Activity browser scenarios passed')
