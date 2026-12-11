import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, type Locator, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

async function capture(page: Page, name: string) {
  const dir = process.env.USECLOUD_VISUAL_POLISH_EVIDENCE
  if (!dir) return
  await mkdir(dir, { recursive: true })
  await page.mouse.move(1, 1)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
}
async function dockGeometry(item: Locator) {
  return item.evaluate((el) => {
    const s = getComputedStyle(el),
      r = el.getBoundingClientRect()
    const toolbar = el.closest('[role=toolbar]')!
    const toolbarBounds = toolbar.getBoundingClientRect()
    const toolbarStyle = getComputedStyle(toolbar)
    const icon = el.querySelector('[data-size=dock]')!
    const iconBounds = icon.getBoundingClientRect()
    const marker = el.querySelector('[data-running]')!
    return {
      width: r.width,
      height: r.height,
      border: s.borderTopWidth,
      color: s.borderTopColor,
      bg: s.backgroundColor,
      outerBorder: toolbarStyle.borderTopWidth,
      outerBorderColor: toolbarStyle.borderTopColor,
      outerRadius: parseFloat(toolbarStyle.borderTopLeftRadius),
      iconRadius: parseFloat(getComputedStyle(icon).borderTopLeftRadius),
      iconWidth: iconBounds.width,
      iconHeight: iconBounds.height,
      iconInset: iconBounds.top - toolbarBounds.top,
      markerWidth: marker.getBoundingClientRect().width,
      markerColor: getComputedStyle(marker).backgroundColor,
    }
  })
}
type DockGeometry = Awaited<ReturnType<typeof dockGeometry>>
function assertRoundedDockPlate(value: DockGeometry) {
  const expected = Math.min(
    value.iconWidth / 2,
    value.iconHeight / 2,
    Math.max(0, value.outerRadius - value.iconInset),
  )
  expect(Math.abs(value.iconRadius - expected)).toBeLessThan(0.5)
  expect(value.outerBorder).toBe('1px')
  expect(value.outerBorderColor).not.toBe('rgba(0, 0, 0, 0)')
}
function assertMarkerOnly(active: DockGeometry, inactive: DockGeometry) {
  expect(active.color).toBe('rgba(0, 0, 0, 0)')
  expect(inactive.color).toBe('rgba(0, 0, 0, 0)')
  expect(active.markerWidth).toBeGreaterThan(inactive.markerWidth)
  expect(active.markerColor).not.toBe(inactive.markerColor)
}
async function checkWindow(page: Page) {
  const frame = page.locator('[data-app-window]')
  const title = frame.getByRole('heading', { name: 'Containers', exact: true })
  await expect(title).toBeVisible()
  const header = frame.locator('header').first()
  await expect(header).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(header).toHaveCSS('background-image', 'none')
  await expect(header).toHaveCSS('border-bottom-width', '0px')
  await expect(header).toHaveCSS('box-shadow', 'none')
  await expect(header).toHaveCSS('backdrop-filter', 'none')
  await expect(frame).toHaveCSS('border-top-width', '1px')
  await expect(frame).toHaveCSS('backdrop-filter', 'none')
  expect(await frame.evaluate((el) => getComputedStyle(el, '::before').backdropFilter)).toBe(
    'blur(28px)',
  )
  const value = await frame.evaluate((el) => {
    const r = el.getBoundingClientRect(),
      title = el.querySelector('h1 span')!,
      icon = el.querySelector('[data-size="window"]')!
    const text = document.createRange()
    text.selectNodeContents(title)
    const t = text.getBoundingClientRect(),
      i = icon.getBoundingClientRect()
    const block = title.getBoundingClientRect()
    return {
      titleAdjacent: t.left >= i.right - 1 && t.left - i.right <= 24,
      titleSeparate: t.bottom <= i.top + 1 && t.left >= r.left,
      textInside:
        t.left >= block.left - 1 &&
        t.right <= block.right + 1 &&
        t.top >= block.top - 1 &&
        t.bottom <= block.bottom + 1,
      rootFont: getComputedStyle(document.documentElement).fontSize,
      font: getComputedStyle(title).fontSize,
      outer: parseFloat(getComputedStyle(el).borderRadius),
      icon: parseFloat(getComputedStyle(icon).borderRadius),
      inset: i.left - r.left,
      topInset: i.top - r.top,
      title: { x: t.x, y: t.y, width: t.width, height: t.height },
    }
  })
  expect(value.titleAdjacent || value.titleSeparate).toBe(true)
  expect(value.textInside).toBe(true)
  expect(value.outer - value.icon).toBeCloseTo(value.inset, 1)
  for (const action of [
    frame.getByRole('button', { name: 'Maximize window' }),
    frame.getByRole('button', { name: 'Close Containers' }),
  ]) {
    const b = (await action.boundingBox())!
    expect(b.width).toBeGreaterThanOrEqual(44)
    expect(b.height).toBeGreaterThanOrEqual(44)
    const t = value.title
    expect(
      b.x >= t.x + t.width - 1 ||
        b.x + b.width <= t.x + 1 ||
        b.y >= t.y + t.height - 1 ||
        b.y + b.height <= t.y + 1,
    ).toBe(true)
  }
  await assertShellGeometry(page)
  return value
}

test('marker-only Dock selection and rounded plates preserve actual shell geometry', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop' && info.project.name !== 'compact')
  await preparePage(page, 'dark')
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible()
  const dock = page.getByRole('toolbar', { name: 'Application launcher' })
  const home = dock.getByRole('link', { name: 'Home', exact: true })
  const containers = dock.getByRole('link', { name: 'Containers', exact: true })
  const beforeHome = await dockGeometry(home),
    beforeApp = await dockGeometry(containers)
  await expect(home).toHaveAttribute('aria-current', 'page')
  expect(beforeHome.bg).toBe('rgba(0, 0, 0, 0)')
  expect(beforeHome.border).toBe(beforeApp.border)
  assertMarkerOnly(beforeHome, beforeApp)
  assertRoundedDockPlate(beforeHome)
  assertRoundedDockPlate(beforeApp)
  if (info.project.name === 'desktop') await capture(page, 'home-desktop')
  await page
    .getByRole('navigation', { name: 'Desktop applications' })
    .getByRole('link', { name: 'Containers' })
    .click()
  await expect(page.getByText('example-container', { exact: true })).toBeInViewport()
  await expect(containers).toHaveAttribute('aria-current', 'page')
  const afterHome = await dockGeometry(home),
    afterApp = await dockGeometry(containers)
  expect(afterApp.bg).toBe('rgba(0, 0, 0, 0)')
  assertMarkerOnly(afterApp, afterHome)
  assertRoundedDockPlate(afterHome)
  assertRoundedDockPlate(afterApp)
  for (const [before, after] of [
    [beforeHome, afterHome],
    [beforeApp, afterApp],
  ]) {
    expect(after!.width).toBe(before!.width)
    expect(after!.height).toBe(before!.height)
    expect(after!.border).toBe(before!.border)
  }
  const measured = await checkWindow(page)
  console.log(
    JSON.stringify({
      project: info.project.name,
      normal: measured,
      beforeHome,
      beforeApp,
      afterHome,
      afterApp,
    }),
  )
  await capture(page, 'containers-' + info.project.name)
  if (info.project.name === 'compact') {
    await page.addStyleTag({ content: 'html {font-size:200% !important}' })
    await expect(page.locator('html')).toHaveCSS('font-size', '32px')
    const enlarged = await checkWindow(page)
    expect(enlarged.font).toBe('40px')
    console.log(JSON.stringify({ project: 'compact-200', enlarged }))
    const enlargedActive = await dockGeometry(containers)
    const enlargedInactive = await dockGeometry(home)
    assertMarkerOnly(enlargedActive, enlargedInactive)
    assertRoundedDockPlate(enlargedActive)
    assertRoundedDockPlate(enlargedInactive)
    console.log(
      JSON.stringify({
        project: 'compact-200-dock',
        active: enlargedActive,
        inactive: enlargedInactive,
      }),
    )
    await capture(page, 'containers-compact-200')
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    await expect(dock).toHaveCSS('backdrop-filter', 'none')
    const active = await dockGeometry(containers),
      inactive = await dockGeometry(home)
    expect(active.border).toBe(inactive.border)
    assertMarkerOnly(active, inactive)
    assertRoundedDockPlate(active)
    assertRoundedDockPlate(inactive)
    const highlight = await page.evaluate(() => {
      const probe = document.createElement('span')
      probe.style.forcedColorAdjust = 'none'
      probe.style.backgroundColor = 'Highlight'
      document.body.append(probe)
      const color = getComputedStyle(probe).backgroundColor
      probe.remove()
      return color
    })
    expect(active.markerColor).toBe(highlight)
    console.log(JSON.stringify({ project: 'compact-200-forced', active, inactive }))
    await page.keyboard.press('Tab')
    await home.focus()
    await page.keyboard.press('ArrowRight')
    const next = dock.getByRole('link', { name: 'Settings' })
    await expect(next).toBeFocused()
    expect(await next.evaluate((el) => el.matches(':focus-visible'))).toBe(true)
    await expect(next).toHaveCSS('outline-style', 'solid')
    expect(
      await next.evaluate((el) => parseFloat(getComputedStyle(el).outlineWidth)),
    ).toBeGreaterThanOrEqual(2)
    await page.keyboard.press('ArrowRight')
    await expect(dock.getByRole('link', { name: 'Store' })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(containers).toBeFocused()
    await expect(containers).toHaveAttribute('aria-current', 'page')
    expect(await containers.evaluate((el) => el.matches(':focus-visible'))).toBe(true)
    await expect(containers).toHaveCSS('outline-style', 'solid')
    await expect(containers).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
    await page.screenshot({
      path: info.outputPath('forced-200-selected-focus.png'),
      animations: 'disabled',
    })
    const frame = page.locator('[data-app-window]')
    const header = frame.locator('header').first()
    await expect(header).toHaveCSS('background-image', 'none')
    await expect(header).toHaveCSS('border-bottom-width', '0px')
    await expect(header).toHaveCSS('backdrop-filter', 'none')
    expect(await frame.evaluate((el) => getComputedStyle(el, '::before').backdropFilter)).toBe(
      'none',
    )
    await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'reduce' })
    await page.evaluate(() => localStorage.setItem('usecloudos-reduce-transparency', 'true'))
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-reduce-transparency', 'true')
    await expect(header).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    expect(await frame.evaluate((el) => getComputedStyle(el, '::before').backdropFilter)).toBe(
      'none',
    )
  }
})
