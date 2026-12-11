import { mkdir } from 'node:fs/promises'
import path from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect } from '@playwright/test'
import { chromium } from 'playwright'

const root = path.resolve(process.argv[2] ?? '/tmp/usecloud-files-menu')
await mkdir(root, { recursive: true })
const base = process.env.FILES_GEOMETRY_FIXTURE_URL ?? 'http://127.0.0.1:4190'
const browser = await chromium.launch({
  executablePath: process.env.USECLOUD_CHROMIUM ?? '/usr/bin/chromium',
})
const title = 'House insurance and household documents for the upcoming annual renewal.pdf'
const time = '2026-12-11T09:12:00Z'
const entries = [
  { name: 'Family', path: 'Family', kind: 'directory', size: 0, modifiedAt: time },
  { name: 'Home & bills', path: 'Home & bills', kind: 'directory', size: 0, modifiedAt: time },
  { name: 'Photos', path: 'Photos', kind: 'directory', size: 0, modifiedAt: time },
  { name: title, path: title, kind: 'file', size: 2400000, modifiedAt: time },
  {
    name: 'Weekend plans.txt',
    path: 'Weekend plans.txt',
    kind: 'file',
    size: 4096,
    modifiedAt: time,
  },
]
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: 'light',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const unexpected = []
  await page.route('**/*', (route) => {
    const req = route.request(),
      u = new URL(req.url())
    if (req.method() !== 'GET' || u.origin !== new URL(base).origin) {
      unexpected.push(req.method() + ' ' + u.pathname)
      return route.abort()
    }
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
      return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    if (u.pathname.startsWith('/api/')) {
      unexpected.push(u.pathname)
      return route.abort()
    }
    return route.continue()
  })
  await page.goto(base + '/e2e/fixture.html?seed=moss&theme=light')
  await page.addStyleTag({ content: 'html {font-size:200% !important}' })
  await expect(page.locator('html')).toHaveCSS('font-size', '32px')
  const file = page.getByRole('button', { name: title, exact: true })
  const opener = page.getByRole('button', { name: 'Actions for ' + title })
  await expect(file).toBeVisible()
  for (const kind of ['dropdown', 'context']) {
    if (kind === 'dropdown') {
      await opener.scrollIntoViewIfNeeded()
      await expect(opener).toBeInViewport({ ratio: 1 })
      await opener.focus()
      await page.keyboard.press('Enter')
    } else {
      await file.scrollIntoViewIfNeeded()
      await file.click({ button: 'right' })
    }
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    const box = await menu.boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(11)
    expect(box.y).toBeGreaterThanOrEqual(11)
    expect(box.x + box.width).toBeLessThanOrEqual(379)
    expect(box.y + box.height).toBeLessThanOrEqual(833)
    const measurement = await menu.evaluate((el) => {
      const s = globalThis.getComputedStyle(el)
      return {
        width: el.clientWidth,
        height: el.clientHeight,
        scrollWidth: el.scrollWidth,
        scrollHeight: el.scrollHeight,
        overflow: s.overflowY,
        availableWidth:
          s.getPropertyValue('--radix-dropdown-menu-content-available-width') ||
          s.getPropertyValue('--radix-context-menu-content-available-width'),
        availableHeight:
          s.getPropertyValue('--radix-dropdown-menu-content-available-height') ||
          s.getPropertyValue('--radix-context-menu-content-available-height'),
      }
    })
    expect(measurement.scrollWidth).toBeLessThanOrEqual(measurement.width + 1)
    expect(measurement.overflow).toBe('auto')
    const details = menu.getByRole('menuitem', { name: 'Details', exact: true })
    // Same reachable-item and keyboard activation assertions as the actual
    // consumer's existing compact 200% acceptance test.
    await details.scrollIntoViewIfNeeded()
    await expect(details).toBeInViewport({ ratio: 0.99 })
    await details.focus()
    await expect(details).toBeFocused()
    await page.screenshot({ path: path.join(root, kind + '-200-details-visible.png') })
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Entry details' })
    await expect(dialog.getByText(title, { exact: true }).first()).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused()
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 })
    const axe = await new AxeBuilder({ page })
      .include('usecloud-files-v0-4-0')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(axe.violations).toEqual([])
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    console.log(JSON.stringify({ kind, box, measurement }))
  }
  expect(unexpected).toEqual([])
} finally {
  await browser.close()
}
