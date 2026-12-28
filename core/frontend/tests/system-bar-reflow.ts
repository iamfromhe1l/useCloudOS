import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'

import { compactLauncher, isCompact } from './compact-shell-fixture'
import { preparePage } from './helpers'

async function capture(page: Page, profile: string, theme: string, state: string) {
  if (!process.env.USECLOUD_SYSTEM_BAR_EVIDENCE) return
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: resolve(
      process.env.USECLOUD_SYSTEM_BAR_EVIDENCE,
      state + '-' + profile + '-' + theme + '.png',
    ),
    animations: 'disabled',
  })
}

async function assertBarFits(bar: Locator) {
  const geometry = await bar.evaluate((el) => {
    const bounds = el.getBoundingClientRect()
    const controls = Array.from(el.querySelectorAll('a, button, time, [role=img]')).flatMap(
      (item) => {
        const box = item.getBoundingClientRect()
        if (!box.width || !box.height) return []
        return [
          {
            name: item.getAttribute('aria-label') ?? item.textContent,
            fits:
              box.x >= bounds.x - 1 &&
              box.right <= bounds.right + 1 &&
              box.y >= bounds.y - 1 &&
              box.bottom <= bounds.bottom + 1,
          },
        ]
      },
    )
    return { overflow: el.scrollWidth - el.clientWidth, controls }
  })
  expect(geometry.overflow, JSON.stringify(geometry)).toBeLessThanOrEqual(1)
  expect(
    geometry.controls.every((control) => control.fits),
    JSON.stringify(geometry),
  ).toBe(true)
}

async function tabTo(page: Page, locator: Locator) {
  for (let index = 0; index < 20; index++) {
    await page.keyboard.press('Tab')
    if (await locator.evaluate((el) => el === document.activeElement)) return
  }
  throw new Error('SystemBar control was not reached by keyboard')
}

// Registered from the existing Control Center CI spec. Medium is explicitly
// exercised in the desktop project, even when CI selects only compact/desktop.
export function registerSystemBarReflowTests() {
  for (const theme of ['light', 'dark']) {
    test('Compact shell at 195 CSS pixels ' + theme, async ({ page }, info) => {
      test.skip(info.project.name !== 'compact')
      // Effective viewport from a 390×844 Chromium window at 200% page zoom.
      await page.setViewportSize({ width: 195, height: 422 })
      await preparePage(page, theme)
      await page.goto('/')
      const bar = page.getByRole('banner', { name: 'System bar' })
      const center = bar.getByRole('button', { name: 'Open control center' })
      const apps = compactLauncher(page)
      await expect(apps).toBeEnabled()
      await page.evaluate(() => document.fonts.ready)
      await assertBarFits(bar)
      const fits = (el: Element) => el.scrollWidth <= el.clientWidth
      expect(await page.locator('html').evaluate(fits)).toBe(true)
      const clock = await bar.locator('time').boundingBox()
      const target = await apps.boundingBox()
      expect(target!.y + target!.height).toBeLessThanOrEqual(clock!.y)
      await tabTo(page, apps)
      await page.keyboard.press('Enter')
      await expect(page.getByRole('menu', { name: 'Applications' })).toBeInViewport()
      await page.keyboard.press('Escape')
      await expect(apps).toBeFocused()
      await tabTo(page, center)
      await page.keyboard.press('Enter')
      const dialog = page.getByRole('dialog', { name: 'Control Center' })
      const settings = dialog.getByRole('button', { name: /Settings Personalize/ })
      await expect(settings).toBeVisible()
      expect(await dialog.evaluate(fits)).toBe(true)
      await tabTo(page, settings)
      await expect(settings).toBeInViewport({ ratio: 1 })
      const axe = await new AxeBuilder({ page }).analyze()
      expect(
        axe.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? '')),
      ).toEqual([])
      await page.keyboard.press('Enter')
      await expect(page.getByRole('heading', { name: 'Desktop wallpaper' })).toBeVisible()
      await expect(page.getByRole('tablist', { name: 'Settings sections' })).toBeVisible()
      expect(
        await page
          .locator('[data-app-window]')
          .evaluate(
            (el) =>
              [el, ...el.querySelectorAll('*')].filter(
                (n) =>
                  getComputedStyle(n).overflowX === 'auto' &&
                  n.getAttribute('role') !== 'tablist' &&
                  n.scrollWidth > n.clientWidth,
              ).length,
          ),
      ).toBe(0)
      await tabTo(page, bar.getByRole('link', { name: 'Open Home' }))
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/\/$/)
    })
  }

  for (const theme of ['light', 'dark']) {
    for (const profile of ['compact', 'medium', 'desktop']) {
      test('SystemBar enlarged text reflow ' + profile + ' ' + theme, async ({ page }, info) => {
        test.skip(info.project.name !== (profile === 'compact' ? 'compact' : 'desktop'))
        if (profile === 'medium') await page.setViewportSize({ width: 768, height: 1024 })
        await preparePage(page, theme)
        await page.goto('/')
        const bar = page.getByRole('banner', { name: 'System bar' })
        await expect(bar.getByText('Home', { exact: true })).toBeVisible()
        await expect(page.getByText('Server responding')).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await assertBarFits(bar)
        const resources = bar.getByRole('button', { name: 'System resources' })
        const status = bar.getByRole('img', { name: /Installed applications:/ })
        if (profile === 'compact') {
          await expect(resources).toBeHidden()
          await expect(status).toBeHidden()
        } else {
          await expect(resources).toBeVisible()
          await expect(status).toBeVisible()
        }
        await capture(page, profile, theme, 'normal')
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
        })
        await page.evaluate(() => document.fonts.ready)
        await capture(page, profile, theme, 'enlarged')
        await assertBarFits(bar)
        const home = bar.getByRole('link', { name: 'Open Home' })
        const center = bar.getByRole('button', { name: 'Open control center' })
        await expect(home).toBeInViewport({ ratio: 1 })
        await expect(center).toBeInViewport({ ratio: 1 })
        const clock = bar.locator('time')
        await expect(clock).toBeInViewport({ ratio: 1 })
        expect(
          await clock.evaluate(
            (el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth,
          ),
        ).toBe(true)
        if (isCompact(page)) {
          await expect(compactLauncher(page)).toBeInViewport({ ratio: 1 })
          await expect(compactLauncher(page)).toHaveAccessibleDescription(
            'Current application: Home',
          )
        } else {
          expect(
            await bar
              .getByText('Home', { exact: true })
              .evaluate((el) => el.scrollWidth <= el.clientWidth),
          ).toBe(true)
        }
        if (profile === 'desktop') {
          await expect(resources).toBeVisible()
          await expect(status).toBeVisible()
        } else {
          await expect(resources).toBeHidden()
          await expect(status).toBeHidden()
        }
        await tabTo(page, home)
        await expect(home).toBeFocused()
        if (profile === 'desktop') {
          await tabTo(page, resources)
          await expect(resources).toBeFocused()
          await page.keyboard.press('Enter')
          const popover = page.getByRole('dialog', { name: 'System resources' })
          await expect(popover).toBeVisible()
          await expect(popover.getByText('CPU', { exact: true })).toBeVisible()
          await page.keyboard.press('Escape')
          await expect(popover).not.toBeVisible()
          await expect(resources).toBeFocused()
        }
        await tabTo(page, center)
        await expect(center).toBeFocused()
        expect(await center.evaluate((el) => el.matches(':focus-visible'))).toBe(true)
        await capture(page, profile, theme, 'keyboard')
        await page.keyboard.press('Enter')
        await expect(page.getByRole('dialog', { name: 'Control Center' })).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog', { name: 'Control Center' })).not.toBeVisible()
        await expect(center).toBeFocused()
        const { violations } = await new AxeBuilder({ page })
          .include('header[aria-label="System bar"]')
          .analyze()
        expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual(
          [],
        )

        // Returning to ordinary text size restores optional indicators where
        // the original viewport supports them, without moving keyboard focus.
        await page.evaluate(() => {
          document.documentElement.style.fontSize = ''
        })
        if (profile === 'compact') {
          await expect(resources).toBeHidden()
          await expect(status).toBeHidden()
        } else {
          await expect(resources).toBeVisible()
          await expect(status).toBeVisible()
        }
        await expect(center).toBeFocused()
        await expect(bar.getByText('Home', { exact: true })).toBeVisible()
        await expect(clock).toBeInViewport({ ratio: 1 })
        await assertBarFits(bar)
        await capture(page, profile, theme, 'restored')
      })
    }
  }
}
