import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

import { assertCompactChrome, isCompact } from './compact-shell-fixture'
import { assertShellGeometry, preparePage } from './helpers'

for (const theme of ['dark', 'light'] as const) {
  test('window sizing preserves the running app in ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    await page.goto('/apps/containers')
    const search = page.getByRole('textbox', { name: 'Search containers by name or image' })
    await search.fill('example')
    await expect(page.getByText('example-container', { exact: true })).toBeVisible()
    const mounted = await search.elementHandle()
    const window = page.locator('[data-app-window]')
    const geometry = await window.boundingBox()
    const route = page.url()
    const capture = async (state: string) => {
      const directory = process.env.USECLOUD_DS3_SHELL_EVIDENCE
      if (!directory) return
      await mkdir(directory, { recursive: true })
      await page.mouse.move(1, 1)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: join(directory, info.project.name + '-' + theme + '-' + state + '.png'),
      })
    }
    await assertShellGeometry(page)
    await capture('default')
    if (isCompact(page)) {
      await assertCompactChrome(page)
      await expect(window).toHaveAttribute('data-maximized', 'true')
      await page.setViewportSize({ width: 1440, height: 900 })
      await expect(window).toHaveAttribute('data-maximized', 'false')
      await expect(page.getByRole('button', { name: 'Maximize window' })).toBeVisible()
      await expect(page.locator('[data-dock]')).toBeVisible()
      await page.getByRole('button', { name: 'Maximize window' }).focus()
      await page.keyboard.press('Enter')
      await expect(window).toHaveAttribute('data-maximized', 'true')
      await expect(page.getByRole('button', { name: 'Restore window' })).toBeFocused()
      await page.setViewportSize({ width: 390, height: 844 })
      await assertCompactChrome(page)
      await expect(page.getByRole('link', { name: 'Open Home' })).toBeFocused()
      await page.setViewportSize({ width: 1440, height: 900 })
      await expect(page.getByRole('button', { name: 'Restore window' })).toBeVisible()
      await page.getByRole('button', { name: 'Restore window' }).click()
      await expect(window).toHaveAttribute('data-maximized', 'false')
      expect(page.url()).toBe(route)
      expect(await mounted!.evaluate((node) => node.isConnected)).toBe(true)
      await expect(search).toHaveValue('example')
      return
    }
    const maximize = page.getByRole('button', { name: 'Maximize window' })
    for (let n = 0; n < 40 && !(await maximize.evaluate((el) => el.matches(':focus'))); n++)
      await page.keyboard.press('Tab')
    await expect(maximize).toBeFocused()
    await page.keyboard.press('Enter')
    const restore = page.getByRole('button', { name: 'Restore window' })
    await expect(restore).toBeFocused()
    await expect(window).toHaveAttribute('data-maximized', 'true')
    expect((await window.boundingBox())!.height).toBeGreaterThan(geometry!.height + 40)
    expect(await window.evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('none')
    expect(await page.evaluate(() => document.fullscreenElement)).toBeNull()
    await restore.blur()
    await capture('maximized')
    await restore.press('Space')
    await expect(maximize).toBeFocused()
    await expect(window).toHaveAttribute('data-maximized', 'false')
    expect(await window.boundingBox()).toEqual(geometry)
    expect(page.url()).toBe(route)
    expect(await mounted!.evaluate((node) => node.isConnected)).toBe(true)
    await expect(search).toHaveValue('example')
    await expect(page.locator('[data-dock]')).toBeVisible()
    const bar = page.getByRole('banner', { name: 'System bar' })
    const regions = await bar.evaluate((el) =>
      Array.from(el.children, (child) => {
        const { left, right } = child.getBoundingClientRect()
        return { left, right }
      }),
    )
    expect(regions[0].right).toBeLessThanOrEqual(regions[1].left)
    expect(regions[1].right).toBeLessThanOrEqual(regions[2].left)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const animated = await maximize.evaluate((button) => {
      const frame = button.closest('[data-app-window]')!
      return new Promise<boolean>((resolve) => {
        ;(button as HTMLButtonElement).click()
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve(frame.getAnimations().length > 0)),
        )
      })
    })
    expect(animated).toBe(true)
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    await expect(bar).toHaveCSS('backdrop-filter', 'none')
    await restore.press('Enter')
    await expect(maximize).toBeFocused()
    await page.emulateMedia({ forcedColors: 'none' })
    await page.evaluate(() => localStorage.setItem('usecloudos-reduce-transparency', 'true'))
    await page.reload()
    await expect(bar).toHaveCSS('backdrop-filter', 'none')
    await expect(page.getByRole('toolbar', { name: 'Application launcher' })).toHaveCSS(
      'backdrop-filter',
      'none',
    )
  })
}
