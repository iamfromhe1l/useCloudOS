import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, type Locator, type Page, test } from '@playwright/test'

import { assertCompactChrome, compactLauncher, openCompactLauncher } from './compact-shell-fixture'
import { preparePage } from './helpers'
import { checkWindow } from './window-header-geometry'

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

test('marker-only Dock selection and rounded plates preserve actual shell geometry', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop')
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
})

test('compact top bar replaces Dock and app titlebar at enlarged text', async ({ page }, info) => {
  test.skip(info.project.name !== 'compact')
  await preparePage(page, 'dark')
  await page.goto('/apps/containers')
  await expect(compactLauncher(page)).toBeEnabled()
  await page.evaluate(() => document.fonts.ready)
  await assertCompactChrome(page)
  await page.addStyleTag({ content: 'html {font-size:200% !important}' })
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await assertCompactChrome(page)
  const menu = await openCompactLauncher(page)
  await expect(menu.getByRole('menuitem', { name: /^Containers/ })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await page.keyboard.press('Escape')
  await expect(compactLauncher(page)).toBeFocused()
  await capture(page, 'containers-compact-200')
})
