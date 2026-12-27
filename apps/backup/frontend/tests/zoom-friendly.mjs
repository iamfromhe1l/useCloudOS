// Local synthetic browser test for Backup Overview and Restore at 200% text zoom.
// Run from the repository root after building @usecloud/backup. Only synthetic
// fixtures are served; no real backup, restore, download or file operation.
//
// Enlarged text is emulated by doubling the root font-size (the same methodology
// as the household accessibility audit); this is not full browser zoom, which
// would also halve the CSS viewport width. The app renders in an open shadow
// root and font-size inherits through the boundary, so setting it on the
// document root scales the whole app. Media-query breakpoints are rem-based
// against the initial font-size and stay fixed, so the compact layout keeps its
// 390px width while text scales.
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { chromium, expect } from '@playwright/test'

const app = 'apps/backup/frontend'
const fixture = 'http://backup.test'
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

// The synthetic state served by the route handler.
let jobs = [confirmed]
let latestOperation = { kind: 'backup', status: 'succeeded', startedAt: confirmed.time }
let trials = [passedTrial]

async function runAxe(page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual(
    [],
  )
}

// The section tabs animate background-color/color for duration-motion-short when
// the active tab changes. An axe snapshot taken mid-transition would measure
// interpolated colors, so motion is frozen to make the a11y check deterministic.
// The app renders in an open shadow root, so the override is injected there.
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

// Emulate 200% text zoom by doubling the root font-size.
async function zoom200(page) {
  await page.evaluate(() => {
    globalThis.document.documentElement.style.fontSize = '200%'
  })
}

// Horizontal overflow across the light DOM and the app shadow root. Returns the
// document overflow, every scroll container that overflows horizontally, and every
// element whose content is clipped horizontally, so a failure names the concrete
// offender. Element-level clipping catches text cut off inside fixed-width controls
// (the same check the household audit applies with assertTextFits).
async function measureOverflow(page) {
  return page.evaluate(() => {
    const host = globalThis.document.querySelector('usecloud-backup-v0-16-0')
    const root = host?.shadowRoot
    const result = {
      document: globalThis.document.documentElement.scrollWidth - globalThis.innerWidth,
      containers: [],
      clipped: [],
    }
    if (!root) return result
    for (const el of root.querySelectorAll('main, section, nav, ul, dl, form')) {
      const overflow = el.scrollWidth - el.clientWidth
      if (overflow > 1) {
        result.containers.push({
          tag: el.tagName.toLowerCase(),
          label: el.getAttribute('aria-label') ?? el.className.toString().slice(0, 60),
          overflow,
        })
      }
    }
    // Elements that legitimately scroll horizontally are excluded; everything else
    // must fit its box. SVG nodes lack scrollWidth/clientWidth and are skipped by
    // the clientWidth guard.
    for (const el of root.querySelectorAll('*')) {
      if (el.clientWidth <= 0) continue
      const style = globalThis.getComputedStyle(el)
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') continue
      const overflow = el.scrollWidth - el.clientWidth
      if (overflow > 1) {
        result.clipped.push({
          tag: el.tagName.toLowerCase(),
          text: (el.textContent || '').trim().slice(0, 30),
          overflow,
        })
      }
    }
    return result
  })
}

async function assertNoHorizontalOverflow(page, context) {
  const metrics = await measureOverflow(page)
  console.log(
    `  overflow ${context}: document=${metrics.document}px`,
    JSON.stringify(metrics.containers),
    JSON.stringify(metrics.clipped),
  )
  assert.ok(metrics.document <= 1, `${context}: document horizontal overflow ${metrics.document}px`)
  assert.deepEqual(
    metrics.containers,
    [],
    `${context}: shadow containers overflow horizontally: ${JSON.stringify(metrics.containers)}`,
  )
  assert.deepEqual(
    metrics.clipped,
    [],
    `${context}: elements clip content horizontally: ${JSON.stringify(metrics.clipped)}`,
  )
}

// Resolve the deepest focused element through open shadow boundaries. The
// headless shell used here does not implement Element.shadowActiveElement, so the
// walk uses shadowRoot.activeElement at each boundary instead.
function isDeepActive(el) {
  let active = globalThis.document.activeElement
  while (active && active.shadowRoot) {
    const inner = active.shadowRoot.activeElement
    if (!inner) break
    active = inner
  }
  return active === el
}

// Chromium does not draw the :focus-visible ring for programmatic focus, so
// focus-indicator checks must reach the element through real keyboard Tab.
async function tabTo(page, locator, context, max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    if (await locator.evaluate(isDeepActive)) return
  }
  throw new Error(`tabTo: ${max} Tab presses did not reach ${context}`)
}

// A focused control must be fully inside the viewport, not clipped at an edge.
async function assertFocusedInViewport(page, locator, context) {
  assert.ok(await locator.evaluate(isDeepActive), `${context}: control is not the focused element`)
  await expect(locator).toBeInViewport({ ratio: 1 })
}

async function assertReachable(page, locator, context) {
  await tabTo(page, locator, context)
  await assertFocusedInViewport(page, locator, context)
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
              plans: [{ id: 'fixture-plan', name: 'Family photos', source }],
              mediaConfigured: true,
            },
          })
        if (url.pathname === '/api/apps/backup/restore' && url.searchParams.has('browse'))
          return route.fulfill({
            json: {
              entries: [
                { name: 'notes.txt', directory: false, size: 12 },
                { name: 'scans', directory: true, size: 0 },
              ],
            },
          })
        if (url.pathname === '/api/apps/backup/state')
          return route.fulfill({
            json: {
              name: 'Family photos',
              source,
              sourceKind: 'directory',
              destination: 'media',
              mediaConfigured: true,
              jobs,
              ...(latestOperation && { latestOperation }),
              ...(trials && { trials }),
            },
          })
        unexpected.push(request.method() + ' ' + url.pathname)
        return route.abort()
      })

      const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS
      const sections = page.getByRole('navigation', { name: 'Backup sections' })

      // Overview with a confirmed backup and a passed trial: the richest summary.
      await page.goto(fixture)
      await freezeMotion(page)
      await zoom200(page)
      await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
      await expect(page.getByText('Trial passed', { exact: true })).toBeVisible()
      await assertNoHorizontalOverflow(page, `overview ${layout} ${theme}`)
      await runAxe(page)

      // Capture the navigation before focus moves down to Back up now.
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/sections-zoom-200-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // Keyboard: every section tab and the primary action are reachable and in view.
      for (const name of ['Overview', 'Restore', 'Activity', 'Settings']) {
        await assertReachable(
          page,
          sections.getByRole('button', { name, exact: true }),
          `overview tab ${name} ${layout} ${theme}`,
        )
      }
      await assertReachable(
        page,
        page.getByRole('button', { name: 'Back up now' }),
        `Back up now ${layout} ${theme}`,
      )
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-zoom-200-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // Restore with a confirmed snapshot selected: the date select, snapshot
      // browser, trial restore, download link and recovery kit.
      await sections.getByRole('button', { name: 'Restore', exact: true }).click()
      await expect(page.getByLabel('Backup date')).toBeVisible()
      await page.getByLabel('Backup date').selectOption('snap-old')
      await expect(page.getByRole('region', { name: 'Snapshot contents' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Download folder archive' })).toBeVisible()
      const file = page.getByRole('checkbox', { name: 'notes.txt' })
      await expect(file).toBeVisible()
      await assertNoHorizontalOverflow(page, `restore ${layout} ${theme}`)
      await file.press('Space')
      await page.getByText(/^Selected: 1 · 12 bytes/).press('Enter')
      await expect(page.getByRole('button', { name: 'Remove notes.txt' })).toBeVisible()
      await assertNoHorizontalOverflow(page, `selection ${layout} ${theme}`)
      await page.getByRole('button', { name: 'Clear selection' }).press('Enter')
      await expect(file).not.toBeChecked()
      await runAxe(page)

      // Keyboard: the date select, trial action and download links are reachable.
      await assertReachable(page, page.getByLabel('Backup date'), `Backup date ${layout} ${theme}`)
      await assertReachable(
        page,
        page.getByRole('button', { name: 'Run trial restore' }),
        `Run trial restore ${layout} ${theme}`,
      )
      await assertReachable(
        page,
        page.getByRole('link', { name: 'Download folder archive' }),
        `Download folder archive ${layout} ${theme}`,
      )
      await assertReachable(
        page,
        page.getByRole('link', { name: 'Download recovery instructions' }),
        `Download recovery instructions ${layout} ${theme}`,
      )
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/restore-zoom-200-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      assert.deepEqual(unexpected, [], 'unexpected requests were made')
      console.log(layout, theme, 'PASS')
      await context.close()
    }
  }
} finally {
  await browser.close()
}
