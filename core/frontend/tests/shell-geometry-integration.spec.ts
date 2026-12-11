import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, type Locator, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

async function capture(page: Page, name: string) {
  const directory = process.env.USECLOUD_SHELL_GEOMETRY_EVIDENCE
  if (!directory) return
  await mkdir(directory, { recursive: true })
  await page.mouse.move(1, 1)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(directory, name + '.png') })
}
async function measureTransition(control: Locator) {
  return control.evaluate(async (element) => {
    const frame = element.closest('[data-app-window]')!
    const measure = () => {
      const { x, width, height } = frame.getBoundingClientRect()
      const style = getComputedStyle(frame)
      return {
        x,
        width,
        height,
        radius: parseFloat(style.borderRadius),
        transform: style.transform,
      }
    }
    const samples = [measure()]
    ;(element as HTMLButtonElement).click()
    // Sample real painted layout; using a width cap instead of insets would
    // jump immediately to almost the other endpoint at wide viewports.
    for (let i = 0; i < 20; i++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      samples.push(measure())
    }
    return samples
  })
}
function assertInterpolated(samples: Awaited<ReturnType<typeof measureTransition>>) {
  const first = samples[0]!,
    last = samples.at(-1)!
  const delta = Math.abs(last.width - first.width)
  expect(delta).toBeGreaterThan(700)
  expect(Math.abs(samples[1]!.width - first.width)).toBeLessThan(delta * 0.35)
  const intermediate = samples.filter(
    (s) =>
      s.width > Math.min(first.width, last.width) + 1 &&
      s.width < Math.max(first.width, last.width) - 1,
  )
  expect(intermediate.length).toBeGreaterThanOrEqual(3)
  const direction = Math.sign(last.width - first.width)
  for (let i = 1; i < samples.length; i++)
    expect(direction * (samples[i]!.width - samples[i - 1]!.width)).toBeGreaterThanOrEqual(-1)
  expect(samples.every((s) => s.transform === 'none')).toBe(true)
}

test('wide window interpolates effective inset without a live application remount', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop')
  await page.setViewportSize({ width: 2560, height: 1440 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await preparePage(page, 'dark')
  await page.goto('/apps/containers')
  const search = page.getByRole('textbox', { name: 'Search containers by name or image' })
  await search.fill('example')
  await expect(page.getByText('example-container', { exact: true })).toBeVisible()
  const mounted = await search.elementHandle()
  const route = page.url()
  const frame = page.locator('[data-app-window]')
  await expect(frame).toHaveCSS('border-radius', '28px')
  await expect(frame).toHaveCSS('width', '1760px')
  await assertShellGeometry(page)
  await capture(page, 'wide-normal')
  const maximize = page.getByRole('button', { name: 'Maximize window' })
  for (let i = 0; i < 40 && !(await maximize.evaluate((el) => el.matches(':focus-visible'))); i++)
    await page.keyboard.press('Tab')
  await expect(maximize).toBeFocused()
  const expanded = await measureTransition(maximize)
  assertInterpolated(expanded)
  await expect(frame).toHaveCSS('width', '2560px')
  await expect(frame).toHaveCSS('border-radius', '20px')
  await expect(page.locator('[data-dock]')).toBeHidden()
  const restore = page.getByRole('button', { name: 'Restore window' })
  await expect(restore).toBeFocused()
  await capture(page, 'wide-maximized')
  const reduced = await measureTransition(restore)
  assertInterpolated(reduced)
  await expect(frame).toHaveCSS('border-radius', '28px')
  await expect(frame).toHaveCSS('width', '1760px')
  await expect(page.locator('[data-dock]')).toBeVisible()
  await expect(maximize).toBeFocused()
  expect(page.url()).toBe(route)
  await expect(search).toHaveValue('example')
  expect(await mounted!.evaluate((el) => el.isConnected)).toBe(true)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press('Enter')
  await expect(restore).toBeFocused()
  await expect(frame).toHaveCSS('transition-property', 'none')
  await expect(frame).toHaveCSS('width', '2560px')
  await page.keyboard.press('Space')
  await expect(maximize).toBeFocused()
  await expect(frame).toHaveCSS('width', '1760px')
  console.log(JSON.stringify({ expanded, reduced }))
})

test('compact shell target and concentric Dock geometry remain reachable at 200% text', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'compact')
  await preparePage(page, 'dark')
  await page.goto('/apps/containers')
  await expect(page.getByText('example-container', { exact: true })).toBeVisible()
  const frame = page.locator('[data-app-window]')
  await expect(frame).toHaveCSS('border-radius', '20px')
  const bar = page.getByRole('banner', { name: 'System bar' })
  const launcher = bar.getByRole('link', { name: 'Open Home' })
  const dock = page.getByRole('toolbar', { name: 'Application launcher' })
  const read = () =>
    page.evaluate(() => {
      const bar = document.querySelector('[aria-label="System bar"]')!
      const launcher = bar.querySelector('[aria-label="Open Home"]')!
      const glyph = launcher.querySelector('span')!
      const control = bar.querySelector('[aria-label="Open control center"]')!
      const dock = document.querySelector('[aria-label="Application launcher"]')!
      const item = dock.querySelector('a')!
      const rect = (el: Element) => {
        const { x, y, width, height, right, bottom } = el.getBoundingClientRect()
        return { x, y, width, height, right, bottom }
      }
      const dc = getComputedStyle(dock),
        ic = getComputedStyle(item)
      return {
        rootFont: getComputedStyle(document.documentElement).fontSize,
        launcher: rect(launcher),
        glyph: rect(glyph),
        control: rect(control),
        bar: rect(bar),
        overflow: bar.scrollWidth - bar.clientWidth,
        barRegions: [...bar.children].map(rect),
        outer: parseFloat(dc.borderRadius),
        inner: parseFloat(ic.borderRadius),
        inset: parseFloat(dc.paddingLeft) + parseFloat(dc.borderLeftWidth),
        dock: rect(dock),
        item: rect(item),
      }
    })
  for (const scale of [100, 200]) {
    if (scale === 200) {
      await page.addStyleTag({ content: 'html {font-size:200% !important}' })
      await expect(page.locator('html')).toHaveCSS('font-size', '32px')
      const windowTitle = frame.getByRole('heading', { name: 'Containers', exact: true })
      const barTitle = bar.getByText('Containers', { exact: true })
      await expect(windowTitle).toBeVisible()
      // A parent can appear visible while the actual text is clipped by a
      // nested truncate span. Check the painted text range, not only its node.
      for (const title of [barTitle, windowTitle.locator('span')]) {
        const text = await title.evaluate((el) => {
          const range = document.createRange()
          range.selectNodeContents(el)
          const box = el.getBoundingClientRect()
          return {
            widthOverflow: el.scrollWidth - el.clientWidth,
            heightOverflow: el.scrollHeight - el.clientHeight,
            allTextInside: [...range.getClientRects()].every(
              (rect) =>
                rect.left >= box.left - 1 &&
                rect.right <= box.right + 1 &&
                rect.top >= box.top - 1 &&
                rect.bottom <= box.bottom + 1,
            ),
            fontSize: getComputedStyle(el).fontSize,
            lineCount: range.getClientRects().length,
          }
        })
        expect(text.widthOverflow).toBeLessThanOrEqual(1)
        expect(text.heightOverflow).toBeLessThanOrEqual(1)
        expect(text.allTextInside).toBe(true)
        expect(text.lineCount).toBe(1)
        expect(parseFloat(text.fontSize)).toBeGreaterThanOrEqual(28)
      }
      const headingBox = (await windowTitle.boundingBox())!
      for (const control of [
        frame.getByRole('button', { name: 'Maximize window' }),
        frame.getByRole('button', { name: 'Close Containers' }),
      ]) {
        const box = (await control.boundingBox())!
        expect(box.width).toBeGreaterThanOrEqual(44)
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.y).toBeGreaterThanOrEqual(headingBox.y + headingBox.height)
      }
      await assertShellGeometry(page)
    }
    const value = await read()
    expect(value.launcher.width).toBeGreaterThanOrEqual(44)
    expect(value.launcher.height).toBeGreaterThanOrEqual(44)
    expect(value.control.width).toBeGreaterThanOrEqual(44)
    expect(value.control.height).toBeGreaterThanOrEqual(44)
    expect(value.glyph.width).toBeLessThanOrEqual(24)
    expect(value.launcher.y).toBeGreaterThanOrEqual(value.bar.y)
    expect(value.launcher.bottom).toBeLessThanOrEqual(value.bar.bottom)
    expect(value.overflow).toBeLessThanOrEqual(1)
    expect(value.barRegions[0]!.right).toBeLessThanOrEqual(value.barRegions[1]!.x)
    expect(value.barRegions[1]!.right).toBeLessThanOrEqual(value.barRegions[2]!.x)
    expect(value.outer - value.inner).toBeCloseTo(value.inset, 1)
    expect(value.item.height).toBeGreaterThanOrEqual(44)
    expect(value.item.width).toBeGreaterThanOrEqual(44)
    console.log(JSON.stringify({ scale, ...value }))
    await capture(page, 'compact-' + scale)
  }
  await expect(bar).toHaveCSS('backdrop-filter', 'blur(28px)')
  await expect(dock).toHaveCSS('backdrop-filter', 'blur(28px)')
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await expect(bar).toHaveCSS('backdrop-filter', 'none')
  await expect(dock).toHaveCSS('backdrop-filter', 'none')
  for (let i = 0; i < 20 && !(await launcher.evaluate((el) => el.matches(':focus-visible'))); i++)
    await page.keyboard.press('Tab')
  await expect(launcher).toBeFocused()
  await capture(page, 'compact-200-forced-focus')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible()
  await expect(bar.getByText('Home', { exact: true })).toBeVisible()
  expect(
    await bar.getByText('Home', { exact: true }).evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true)
  await page.emulateMedia({ forcedColors: 'none' })
  await page.evaluate(() => localStorage.setItem('usecloudos-reduce-transparency', 'true'))
  await page.reload()
  await expect(bar).toHaveCSS('backdrop-filter', 'none')
  await expect(dock).toHaveCSS('backdrop-filter', 'none')
})
