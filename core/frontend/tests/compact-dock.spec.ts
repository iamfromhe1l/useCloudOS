import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { assertCompactChrome, compactLauncher, openCompactLauncher } from './compact-shell-fixture'
import { preparePage } from './helpers'

for (const scale of [100, 200]) {
  test('compact top launcher preserves navigation at ' + scale + '%', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await preparePage(page, 'dark')
    await page.goto('/apps/containers')
    await expect(page.getByText('example-container', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Containers', exact: true })).toBeVisible()
    await page.addStyleTag({ content: 'html {font-size:' + scale + '%}' })
    await page.evaluate(() => document.fonts.ready)
    await assertCompactChrome(page)
    const menu = await openCompactLauncher(page)
    const selected = menu.getByRole('menuitem', { name: /^Containers/ })
    await expect(selected).toHaveAttribute('aria-current', 'page')
    await page.keyboard.press('Home')
    for (const name of ['Home', 'Settings', 'Store', 'Containers']) {
      const item = menu.getByRole('menuitem', { name: new RegExp('^' + name + '(?: |$)') })
      await expect(item).toBeFocused()
      await expect(item).toBeInViewport({ ratio: 0.95 })
      await page.keyboard.press('ArrowDown')
    }
    await expect(menu.getByRole('menuitem', { name: 'Open', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByRole('menuitem', { name: 'Close application' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByRole('menuitem', { name: 'Manage application' })).toBeFocused()
    const output = process.env.USECLOUD_DS3_SHELL_EVIDENCE
    if (output) {
      await mkdir(output, { recursive: true })
      await page.screenshot({ path: join(output, 'compact-launcher-' + scale + '.png') })
    }
    expect(
      (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
        ['serious', 'critical'].includes(v.impact ?? ''),
      ),
    ).toEqual([])
    await page.keyboard.press('Escape')
    await expect(compactLauncher(page)).toBeFocused()
    await page.keyboard.press('Enter')
    const settings = menu.getByRole('menuitem', { name: 'Settings', exact: true })
    await settings.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/settings$/)
    // History changes before the lazy route commits and the shell moves focus to main.
    await expect(page).toHaveTitle('Settings · useCloudOS')
    await expect(page.getByRole('heading', { name: 'Appearance', exact: true })).toBeVisible()
    await assertCompactChrome(page)
    const reopen = await openCompactLauncher(page)
    await expect(reopen.getByRole('menuitem', { name: 'Settings', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    )
    const close = reopen.getByRole('menuitem', { name: 'Close application' })
    await close.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/$/)
    await assertCompactChrome(page)
    await page.setViewportSize({ width: 390, height: 480 })
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    await assertCompactChrome(page)
    const reduced = await openCompactLauncher(page)
    await page.keyboard.press('End')
    await expect(reduced.getByRole('menuitem', { name: /^Containers/ })).toBeFocused()
    await expect(reduced.getByRole('menuitem', { name: /^Containers/ })).toBeInViewport({
      ratio: 0.9,
    })
    await page.keyboard.press('Escape')
    await expect(compactLauncher(page)).toBeFocused()
  })
}

test('portaled shell menu focus survives both breakpoint directions without remount', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop')
  await preparePage(page, 'dark')
  await page.goto('/apps/containers')
  const content = page.getByText('example-container', { exact: true })
  await expect(content).toBeVisible()
  const host = await content.evaluateHandle((el) => (el.getRootNode() as ShadowRoot).host)
  const home = page.getByRole('link', { name: 'Open Home' })
  const actions = page.getByRole('button', { name: 'Application actions' })
  await actions.focus()
  await page.keyboard.press('Enter')
  const dockMenu = page.getByRole('menu')
  await expect(dockMenu).toBeVisible()
  await page.keyboard.press('Home')
  await expect(dockMenu.getByRole('menuitem', { name: 'Open', exact: true })).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(dockMenu).toHaveCount(0)
  await expect(home).toBeFocused()
  await expect(page).toHaveURL(/\/apps\/containers$/)
  expect(
    await content.evaluate(
      (el, initial) => (el.getRootNode() as ShadowRoot).host === initial,
      host,
    ),
  ).toBe(true)

  const compactMenu = await openCompactLauncher(page)
  await page.keyboard.press('Home')
  await expect(compactMenu.getByRole('menuitem', { name: 'Home', exact: true })).toBeFocused()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(compactMenu).toHaveCount(0)
  await expect(home).toBeFocused()
  await expect(page).toHaveURL(/\/apps\/containers$/)
  expect(
    await content.evaluate(
      (el, initial) => (el.getRootNode() as ShadowRoot).host === initial,
      host,
    ),
  ).toBe(true)
})
