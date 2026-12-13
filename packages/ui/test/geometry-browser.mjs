import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect } from '@playwright/test'
import { chromium } from 'playwright'

const out = path.resolve(process.argv[2] ?? '/tmp/usecloud-geometry-evidence')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.USECLOUD_CHROMIUM ?? '/usr/bin/chromium',
})
const base = process.env.GEOMETRY_FIXTURE_URL ?? 'http://127.0.0.1:4183'
const tag = 'usecloud-geometry-fixture-v0-1-0'
const results = []

async function open(name, width, height, query = '', media = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: 'reduce',
    ...media,
  })
  const page = await context.newPage()
  await page.goto(base + '/?' + query)
  await expect(page.locator(tag).getByRole('region', { name: 'Content' })).toBeVisible()
  const frame = page.getByLabel('Fixture layout')
  const grid = page.locator(tag).locator('[data-sidebars]')
  const body = page.getByRole('region', { name: 'Content' })
  const overflow = await frame.evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(overflow, name).toBeLessThanOrEqual(1)
  results.push({
    name,
    width,
    height,
    display: await grid.evaluate((el) => globalThis.getComputedStyle(el).display),
    overflow,
  })
  return { page, frame, grid, body }
}
async function capture(page, name) {
  await page.evaluate(() => globalThis.document.fonts.ready)
  await page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
}
async function axe(page, name) {
  const result = await new AxeBuilder({ page })
    .include(tag)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    result.violations.filter((v) => ['critical', 'serious'].includes(v.impact)),
    name,
  ).toEqual([])
}
async function radius(page) {
  const actual = await page.locator(tag).evaluate((host) => {
    const panel = host.shadowRoot.querySelector('[data-geometry="panel"]')
    const inner = host.shadowRoot.querySelector('[data-geometry="inner"]')
    const b = host.shadowRoot.querySelector('[data-geometry="inner"] button')
    const p = globalThis.getComputedStyle(panel),
      i = globalThis.getComputedStyle(inner),
      btn = globalThis.getComputedStyle(b)
    return {
      outer: parseFloat(p.borderRadius),
      inner: parseFloat(i.borderRadius),
      inset: parseFloat(p.paddingTop),
      pill: parseFloat(btn.borderRadius),
      min: btn.minHeight,
    }
  })
  expect(actual.outer - actual.inset).toBe(actual.inner)
  expect(actual.pill).toBe(999)
  return actual
}
try {
  for (const mode of ['dark', 'light']) {
    const { page, grid, body } = await open('desktop-' + mode, 1440, 900, 'mode=' + mode, {
      colorScheme: mode,
    })
    expect(await grid.evaluate((el) => globalThis.getComputedStyle(el).display)).toBe('grid')
    const start = page.getByRole('region', { name: 'Folders' }),
      end = page.getByRole('region', { name: 'Details' })
    expect((await start.boundingBox()).x).toBeLessThan((await body.boundingBox()).x)
    expect((await body.boundingBox()).x).toBeLessThan((await end.boundingBox()).x)
    expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
    const footer = page.getByRole('button', { name: 'Footer action' })
    const before = await footer.boundingBox()
    await body.evaluate((el) => (el.scrollTop = el.scrollHeight))
    await expect(page.getByRole('button', { name: 'Last content action' })).toBeInViewport()
    expect(await footer.boundingBox()).toEqual(before)
    await body.evaluate((el) => (el.scrollTop = 0))
    results.push({ name: 'radius-' + mode, actual: await radius(page) })
    await axe(page, mode)
    await capture(page, 'desktop-' + mode)
    if (mode === 'dark') {
      // Existing app SDK: portal stays inside Shadow DOM, remount resets app-owned state.
      await page.getByRole('button', { name: 'Count 0' }).click()
      await expect(page.getByRole('button', { name: 'Count 1' })).toBeVisible()
      await page.getByRole('button', { name: 'Open details' }).click()
      await expect(page.getByText("Inside this app's portal")).toBeVisible()
      expect(
        await page.evaluate((tag) => {
          const root = globalThis.document.querySelector(tag).shadowRoot
          return (
            !!root.querySelector('[data-state="open"][role="dialog"]') &&
            !globalThis.document.querySelector('[role="dialog"]')
          )
        }, tag),
      ).toBe(true)
      await page.getByRole('button', { name: 'Close details' }).click()
      await page.getByRole('button', { name: 'Remount fixture' }).click()
      await expect(page.getByRole('button', { name: 'Count 0' })).toBeVisible()
      await expect(page.locator(tag)).toHaveCount(1)
      // 200% root text must collapse the split and keep all controls reachable.
      await page.evaluate(() => (globalThis.document.documentElement.style.fontSize = '200%'))
      await expect
        .poll(() => grid.evaluate((el) => globalThis.getComputedStyle(el).display))
        .toBe('flex')
      await footer.scrollIntoViewIfNeeded()
      await expect(footer).toBeInViewport()
      const frame = page.getByLabel('Fixture layout')
      expect(await frame.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await capture(page, 'desktop-200')
      results.push({ name: 'lifecycle-and-200', pass: true })
    }
    await page.close()
  }
  for (const mode of ['dark', 'light']) {
    const { page, grid, body } = await open('compact-' + mode, 390, 844, 'mode=' + mode, {
      colorScheme: mode,
    })
    expect(await grid.evaluate((el) => globalThis.getComputedStyle(el).display)).toBe('flex')
    expect(await body.evaluate((el) => globalThis.getComputedStyle(el).overflowY)).toBe('visible')
    await axe(page, mode)
    await capture(page, 'compact-' + mode)
    await page.getByRole('button', { name: 'Footer action' }).scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name: 'Footer action' })).toBeInViewport()
    if (mode === 'dark') {
      await page.evaluate(() => (globalThis.document.documentElement.style.fontSize = '200%'))
      const contentAction = page.getByRole('button', { name: 'Count 0' })
      await contentAction.scrollIntoViewIfNeeded()
      await expect(contentAction).toBeInViewport()
      expect(
        await page.getByLabel('Fixture layout').evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1)
      await capture(page, 'compact-200')
      await page.emulateMedia({ forcedColors: 'active' })
      const primary = page.getByRole('button', { name: 'Primary action' })
      for (
        let i = 0;
        i < 10 && !(await primary.evaluate((el) => el.matches(':focus-visible')));
        i++
      )
        await page.keyboard.press('Tab')
      await expect(primary).toBeFocused()
      await capture(page, 'compact-200-forced')
      results.push({ name: 'compact-200-and-forced', pass: true })
    }
    await page.close()
  }
  for (const slots of ['body', 'start', 'end', 'both']) {
    const { page, grid } = await open('optional-' + slots, 900, 700, 'slots=' + slots)
    expect(await grid.evaluate((el) => globalThis.getComputedStyle(el).display)).toBe(
      slots === 'both' ? 'flex' : 'grid',
    )
    await expect(page.locator(tag).getByRole('region')).toHaveCount(
      slots === 'body' ? 1 : slots === 'both' ? 3 : 2,
    )
    if (slots === 'body')
      await expect(page.getByRole('button', { name: 'Footer action' })).toHaveCount(0)
    await page.close()
  }
  const rtl = await open('rtl', 1440, 900, 'rtl=1')
  expect((await rtl.page.getByRole('region', { name: 'Folders' }).boundingBox()).x).toBeGreaterThan(
    (await rtl.body.boundingBox()).x,
  )
  expect((await rtl.page.getByRole('region', { name: 'Details' }).boundingBox()).x).toBeLessThan(
    (await rtl.body.boundingBox()).x,
  )
  const toggle = rtl.page.getByRole('switch', { name: 'Example switch' })
  const thumb = toggle.locator('span')
  const unchecked = await thumb.boundingBox()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  expect((await thumb.boundingBox()).x).toBeLessThan(unchecked.x)
  await capture(rtl.page, 'desktop-rtl')
  await rtl.page.close()

  const legacy = await open('legacy-host', 1440, 900, 'legacy=1')
  results.push({ name: 'legacy-token-fallback', actual: await radius(legacy.page) })
  await legacy.page.close()

  const forced = await open('forced-colors', 1440, 900, 'mode=dark', {
    colorScheme: 'dark',
    forcedColors: 'active',
  })
  const primary = forced.page.getByRole('button', { name: 'Primary action' })
  const pair = await primary.evaluate((el) => ({
    foreground: globalThis.getComputedStyle(el).color,
    background: globalThis.getComputedStyle(el).backgroundColor,
  }))
  expect(pair.foreground).not.toBe(pair.background)
  expect(pair.foreground).toBe('rgb(255, 255, 255)')
  expect(pair.background).toBe('rgb(0, 0, 0)')
  for (let i = 0; i < 10 && !(await primary.evaluate((el) => el.matches(':focus-visible'))); i++)
    await forced.page.keyboard.press('Tab')
  await expect(primary).toBeFocused()
  expect(await primary.evaluate((el) => globalThis.getComputedStyle(el).outlineStyle)).toBe('solid')
  await axe(forced.page, 'forced')
  await capture(forced.page, 'forced-colors')
  results.push({ name: 'forced-system-pair', pair })
  await forced.page.close()
  await writeFile(path.join(out, 'results.json'), JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results, null, 2))
} finally {
  await browser.close()
}
