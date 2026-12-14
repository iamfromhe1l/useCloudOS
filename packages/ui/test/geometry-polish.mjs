import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { expect } from '@playwright/test'
import { chromium } from 'playwright'

const out = path.resolve(process.argv[2] ?? '/tmp/usecloud-geometry-polish')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.USECLOUD_CHROMIUM ?? '/usr/bin/chromium',
})
const base = process.env.GEOMETRY_FIXTURE_URL ?? 'http://127.0.0.1:4194'
const records = []

async function open(viewport, direction = '', mode = 'dark') {
  const context = await browser.newContext({ viewport, colorScheme: mode, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(base + '/?polish=1&mode=' + mode + direction)
  const body = page.getByRole('region', { name: 'Content' })
  await expect(body).toBeVisible()
  const frame = page.getByLabel('Fixture layout')
  const start = page.getByRole('region', { name: 'Folders' })
  const end = page.getByRole('region', { name: 'Details' })
  const measure = () =>
    frame.evaluate((el) => {
      const grid = el.querySelector('[data-sidebars]'),
        start = grid.querySelector('[aria-label=Folders]'),
        end = grid.querySelector('[aria-label=Details]'),
        body = grid.querySelector('[aria-label=Content]'),
        central = body.parentElement
      const rect = (x) => {
        const r = x.getBoundingClientRect()
        return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }
      }
      const style = (x) => {
        const s = globalThis.getComputedStyle(x)
        return {
          padding: s.paddingInlineStart,
          paddingTop: s.paddingBlockStart,
          overflow: s.overflowY,
          bg: s.backgroundColor,
          radius: s.borderRadius,
        }
      }
      const g = globalThis.getComputedStyle(grid)
      return {
        grid: rect(grid),
        display: g.display,
        gap: g.columnGap,
        inset: g.paddingInlineStart,
        start: rect(start),
        startStyle: style(start),
        end: rect(end),
        endStyle: style(end),
        central: rect(central),
        body: rect(body),
        bodyStyle: style(body),
        bodyHeader: rect(central.firstElementChild),
        bodyFooter: rect(central.lastElementChild),
        overflow: el.scrollWidth - el.clientWidth,
      }
    })
  return { page, context, frame, start, end, body, measure }
}
try {
  const desktop = await open({ width: 1440, height: 900 })
  const v = await desktop.measure()
  expect(v.display).toBe('grid')
  expect(v.gap).toBe('16px')
  expect(v.inset).toBe('12px')
  expect(v.startStyle.padding).toBe('16px')
  expect(v.endStyle.padding).toBe('16px')
  expect(v.bodyStyle.padding).toBe('16px')
  expect(v.bodyStyle.paddingTop).toBe('0px')
  expect(v.end.w).toBe(288)
  expect(v.start.y).toBe(v.central.y)
  expect(v.end.y).toBe(v.central.y)
  expect(v.start.bottom).toBe(v.central.bottom)
  expect(v.end.bottom).toBe(v.central.bottom)
  expect(v.end.y).toBeLessThanOrEqual(v.bodyHeader.y)
  expect(v.end.bottom).toBeGreaterThanOrEqual(v.bodyFooter.bottom)
  expect(v.central.x - v.start.right).toBe(16)
  expect(v.end.x - v.central.right).toBe(16)
  expect(v.overflow).toBeLessThanOrEqual(1)
  const install = desktop.page.getByRole('button', { name: 'Install' })
  const openLink = desktop.page.getByRole('link', { name: 'Open', exact: true })
  const actionGeometry = (locator) =>
    locator.evaluate((el) => {
      const s = globalThis.getComputedStyle(el),
        r = el.getBoundingClientRect()
      return { width: r.width, height: r.height, radius: s.borderRadius }
    })
  expect(await actionGeometry(install)).toEqual(await actionGeometry(openLink))
  await desktop.page.screenshot({ path: path.join(out, 'layout-desktop.png') })
  records.push({ name: 'desktop', ...v, action: await actionGeometry(install) })
  await desktop.context.close()
  const rtl = await open({ width: 1440, height: 900 }, '&rtl=1', 'light')
  const rv = await rtl.measure()
  expect(rv.start.x - rv.central.right).toBe(16)
  expect(rv.central.x - rv.end.right).toBe(16)
  expect(rv.end.y).toBe(rv.central.y)
  expect(rv.end.bottom).toBe(rv.central.bottom)
  records.push({ name: 'rtl', ...rv })
  await rtl.context.close()
  const compact = await open({ width: 390, height: 844 })
  const cv = await compact.measure()
  expect(cv.display).toBe('flex')
  expect(cv.gap).toBe('12px')
  expect(cv.inset).toBe('8px')
  expect(cv.endStyle.padding).toBe('12px')
  expect(cv.bodyStyle.padding).toBe('12px')
  expect(cv.bodyStyle.overflow).toBe('visible')
  expect(cv.end.y).toBeGreaterThan(cv.central.bottom)
  expect(cv.overflow).toBeLessThanOrEqual(1)
  await compact.page.getByRole('heading', { name: 'Content area' }).scrollIntoViewIfNeeded()
  await compact.page.screenshot({ path: path.join(out, 'layout-compact.png') })
  await compact.page.addStyleTag({ content: 'html {font-size:200% !important}' })
  await expect(compact.page.locator('html')).toHaveCSS('font-size', '32px')
  const zoom = await compact.measure()
  expect(zoom.display).toBe('flex')
  expect(zoom.overflow).toBeLessThanOrEqual(1)
  const footer = compact.page.getByRole('button', { name: 'Footer action' })
  await footer.scrollIntoViewIfNeeded()
  await expect(footer).toBeInViewport()
  await compact.page.emulateMedia({ forcedColors: 'active' })
  await footer.focus()
  await compact.page.keyboard.press('Shift+Tab')
  await compact.page.keyboard.press('Tab')
  await expect(footer).toBeFocused()
  records.push({ name: 'compact', ...cv }, { name: 'compact-200', ...zoom })
  await compact.context.close()
  await writeFile(path.join(out, 'measurements.json'), JSON.stringify(records, null, 2))
  console.log(JSON.stringify(records, null, 2))
} finally {
  await browser.close()
}
