import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { expect } from '@playwright/test'
const browser = await chromium.launch({
  executablePath: process.env.USECLOUD_CHROMIUM ?? '/usr/bin/chromium',
})
const base = process.env.FILES_GEOMETRY_FIXTURE_URL ?? 'http://127.0.0.1:4184'
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  colorScheme: 'dark',
  forcedColors: 'active',
  reducedMotion: 'reduce',
})
const page = await context.newPage()
await page.route('**/*', (route) => {
  const req = route.request(),
    u = new URL(req.url())
  if (req.method() !== 'GET' || u.origin !== new URL(base).origin) return route.abort()
  if (u.pathname === '/api/apps/files/root')
    return route.fulfill({
      json: {
        name: 'Shared storage',
        writable: true,
        availableBytes: 30 * 1024 ** 3,
        totalBytes: 64 * 1024 ** 3,
        maxUploadBytes: 10 * 1024 ** 2,
      },
    })
  if (u.pathname === '/api/apps/files/entries')
    return route.fulfill({
      json: {
        entries: [
          {
            name: 'Documents',
            path: 'Documents',
            kind: 'directory',
            size: 0,
            modifiedAt: '2026-12-11T09:12:00Z',
          },
          {
            name: 'House insurance.pdf',
            path: 'House insurance.pdf',
            kind: 'file',
            size: 2400000,
            modifiedAt: '2026-12-11T09:12:00Z',
          },
        ],
        total: 2,
        offset: 0,
        limit: 100,
      },
    })
  if (u.pathname.startsWith('/api/')) {
    console.log('aborted unused fixture route', u.pathname)
    return route.abort()
  }
  return route.continue()
})
try {
  await page.goto(base + '/e2e/fixture.html?seed=moss&theme=dark')
  await expect(page.getByRole('button', { name: 'House insurance.pdf', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'House insurance.pdf', exact: true }).click()
  const tag = 'usecloud-files-v0-4-0'
  const primary = await page
    .locator(tag)
    .locator('button.border-primary')
    .evaluateAll((els) =>
      els.map((el) => ({
        name: el.textContent,
        fg: globalThis.getComputedStyle(el).color,
        bg: globalThis.getComputedStyle(el).backgroundColor,
      })),
    )
  const result = await new AxeBuilder({ page })
    .include(tag)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  console.log(
    JSON.stringify(
      {
        primary,
        violations: result.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
        })),
      },
      null,
      2,
    ),
  )
  const reverted = await page.locator(tag).evaluate((host) => {
    let count = 0
    function walk(rules) {
      for (const rule of rules) {
        if (
          rule.selectorText === '.pill-button:not(:disabled)' &&
          rule.style?.getPropertyValue('color')
        ) {
          rule.style.removeProperty('color')
          rule.style.removeProperty('background-color')
          count++
        }
        if (rule.cssRules) walk(rule.cssRules)
      }
    }
    for (const sheet of host.shadowRoot.styleSheets) walk(sheet.cssRules)
    return count
  })
  expect(reverted).toBe(1)
  console.log(JSON.stringify({ reverted }))
  const baseline = await new AxeBuilder({ page })
    .include(tag)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  console.log(
    JSON.stringify(
      {
        baseline: baseline.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
        })),
      },
      null,
      2,
    ),
  )
  expect(
    baseline.violations.some(
      (v) =>
        v.id === 'color-contrast' &&
        v.nodes.some(
          (n) => n.failureSummary?.includes('#233100') && n.failureSummary?.includes('#000000'),
        ),
    ),
  ).toBe(true)
  await page.reload()
  await expect(page.getByRole('button', { name: 'House insurance.pdf', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'House insurance.pdf', exact: true }).click()
  if (process.env.FILES_GEOMETRY_EVIDENCE)
    await page.screenshot({ path: process.env.FILES_GEOMETRY_EVIDENCE })
  expect(primary.length).toBeGreaterThan(0)
  expect(primary.every((b) => b.fg === 'rgb(255, 255, 255)' && b.bg === 'rgb(0, 0, 0)')).toBe(true)
  expect(result.violations).toEqual([])
} finally {
  await browser.close()
}
