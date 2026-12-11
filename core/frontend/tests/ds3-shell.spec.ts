import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import {
  assertCompactChrome,
  assertCompactCloseMenu,
  closeApplication,
  compactLauncher,
  isCompact,
} from './compact-shell-fixture'
import { assertHostedAppHeight, assertShellGeometry, preparePage } from './helpers'

for (const theme of ['dark', 'light']) {
  for (const [palette, seed] of [
    ['moss', '#a7c957'],
    ['lavender', '#9475b5'],
  ] as const) {
    test(`shell navigation in ${theme} with ${palette}`, async ({ page }, info) => {
      await preparePage(page, theme)
      await page.addInitScript(
        (value) => localStorage.setItem('usecloudos-theme-seed', value),
        seed,
      )
      const capture = async (state: string) => {
        await page.evaluate(() => document.fonts.ready)
        const directory = process.env.USECLOUD_DS3_SHELL_EVIDENCE
        if (directory) {
          await mkdir(directory, { recursive: true })
          await page.screenshot({
            path: join(directory, `${info.project.name}-${theme}-${palette}-${state}.png`),
          })
        }
      }
      await page.goto('/')
      const capacity = page.getByRole('meter', { name: 'Available data storage' })
      await expect(capacity).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      await expect(page.locator('html')).toHaveAttribute('data-theme-seed', seed)
      await assertShellGeometry(page)
      await capture('home')
      const controls = page.getByRole('button', { name: 'Open control center' })
      await controls.press('Enter')
      await expect(page.getByRole('dialog', { name: 'Control Center' })).toBeVisible()
      await expect(page.getByText('No recent system events')).toBeVisible()
      await capture('controls')
      await page.keyboard.press('Escape')
      await expect(controls).toBeFocused()
      await page
        .getByRole('navigation', { name: 'Desktop applications' })
        .getByRole('link', { name: 'Containers' })
        .click()
      await expect(page.getByRole('heading', { name: 'Containers', exact: true })).toBeVisible()
      if (!isCompact(page))
        await expect(
          page.getByRole('button', { name: 'Close Containers', exact: true }),
        ).toBeVisible()
      const row = page.getByText('example-container', { exact: true })
      await expect(row).toBeVisible()
      await assertHostedAppHeight(page, 'containers')
      await expect(row).toBeInViewport({ ratio: 0.99 })
      await assertShellGeometry(page)
      if (isCompact(page)) {
        await assertCompactCloseMenu(page)
      } else {
        const plate = page.locator('[data-app-window] [data-size="window"]').first()
        const dockPlate = page.locator('[data-size="dock"]').first()
        for (const [icon, rem] of [
          [plate, 3],
          [dockPlate, 3.6],
        ] as const) {
          const expected = await page
            .locator('html')
            .evaluate((root, size) => parseFloat(getComputedStyle(root).fontSize) * size, rem)
          const box = await icon.boundingBox()
          expect(box?.width).toBeCloseTo(expected, 1)
          expect(box?.height).toBeCloseTo(expected, 1)
        }
        const close = page.getByRole('button', { name: 'Close Containers', exact: true })
        for (
          let index = 0;
          index < 40 && !(await close.evaluate((button) => button.matches(':focus-visible')));
          index++
        ) {
          await page.keyboard.press('Tab')
        }
        await expect(close).toBeFocused()
      }
      await capture('window')
      await page.route('**/api/v1/session', (route) =>
        route.fulfill({
          status: 401,
          json: { error: { code: 'UNAUTHORIZED', message: 'Sign in required' } },
        }),
      )
      await page.reload()
      await expect(page.getByRole('heading', { name: 'Welcome home' })).toBeVisible()
      await capture('login')
    })
  }
}

test('expanded text, forced colors and keyboard keep shell actions reachable', async ({ page }) => {
  await preparePage(page, 'dark')
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await page.goto('/')
  await page.addStyleTag({ content: 'html { font-size: 200%; }' })
  const details = page.getByText('Technical details', { exact: true })
  await details.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'System widgets' })).toBeVisible()
  await assertShellGeometry(page)
  const control = page.getByRole('button', { name: 'Open control center' })
  await control.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Control Center' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Close control center' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(control).toBeFocused()
})

test('keyboard journey through launcher, window and Dock at reflow sizes', async ({
  page,
}, info) => {
  const compact = info.project.name === 'compact'
  if (compact) await page.setViewportSize({ width: 320, height: 844 })
  await preparePage(page, 'dark')
  await page.goto('/')
  if (!compact) await page.addStyleTag({ content: 'html { font-size: 200%; }' })
  const tabTo = async (target: import('@playwright/test').Locator) => {
    for (let steps = 0; steps < 30; steps++) {
      await page.keyboard.press('Tab')
      if (await target.evaluate((element) => element.matches(':focus'))) break
    }
    await expect(target).toBeFocused()
  }
  await assertShellGeometry(page)
  const launcher = page.getByRole('navigation', { name: 'Desktop applications' })
  await tabTo(launcher.getByRole('link', { name: 'Containers' }))
  await page.keyboard.press('Enter')
  if (compact) {
    await assertCompactChrome(page)
    await closeApplication(page, 'Containers')
    await expect(launcher).toBeVisible()
    await tabTo(compactLauncher(page))
    await page.keyboard.press('Enter')
    const menu = page.getByRole('menu', { name: 'Applications' })
    await page.keyboard.press('Home')
    await expect(menu.getByRole('menuitem', { name: 'Home', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByRole('menuitem', { name: 'Settings', exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(compactLauncher(page)).toBeFocused()
    return
  }
  const close = page.getByRole('button', { name: 'Close Containers' })
  await expect(close).toBeVisible()
  await assertShellGeometry(page)
  await tabTo(close)
  await page.keyboard.press('Enter')
  await expect(launcher).toBeVisible()
  const dock = page.getByRole('navigation', { name: 'Primary navigation' })
  const home = dock.getByRole('link', { name: 'Home', exact: true })
  await tabTo(home)
  await page.keyboard.press('Shift+Tab')
  await expect(home).not.toBeFocused()
  await page.keyboard.press('Tab')
  await expect(home).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(dock.getByRole('link', { name: 'Settings' })).toBeFocused()
})

for (const theme of ['light', 'dark']) {
  test('saved wallpaper reading surfaces in ' + theme, async ({ page, context }) => {
    await preparePage(page, theme)
    await page.goto('/settings')
    await expect(page.getByRole('button', { name: 'Choose image' })).toBeEnabled()
    const pixels = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = 'black'
      ctx.fillRect(0, 0, canvas.width / 2, canvas.height)
      return canvas.toDataURL().split(',')[1]!
    })
    await page.getByLabel('Wallpaper image file').setInputFiles({
      name: 'contrast.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pixels, 'base64'),
    })
    await expect(page.getByText('contrast.png', { exact: true })).toBeVisible()
    await page.goto('/')
    const wallpaper = page.locator('[data-wallpaper-kind="image"]')
    await expect(wallpaper).toHaveCSS('background-image', /blob:/)
    const session = await context.newCDPSession(page)
    for (const features of [
      [],
      [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
      [{ name: 'forced-colors', value: 'active' }],
    ]) {
      await session.send('Emulation.setEmulatedMedia', { features })
      for (const feature of features) {
        expect(
          await page.evaluate(
            ({ name, value }) => matchMedia('(' + name + ': ' + value + ')').matches,
            feature,
          ),
        ).toBe(true)
      }
      for (const section of ['Your apps', 'Your cloud at home']) {
        await expect(page.getByRole('region', { name: section })).toHaveCSS(
          'background-color',
          /^rgb\(/,
        )
      }
      if (!features.some(({ name }) => name === 'forced-colors')) {
        const audit = await new AxeBuilder({ page })
          .include('[data-workspace]')
          .withRules(['color-contrast'])
          .analyze()
        expect(audit.violations).toEqual([])
      }
    }
  })
}

test('capacity meter waits for a valid current filesystem', async ({ page }) => {
  await preparePage(page, 'dark')
  let total = 0
  let available = 0
  await page.route('**/api/v1/storage/filesystems', (route) =>
    route.fulfill({
      json: {
        filesystems: [{ mount_point: '/data', total_bytes: total, available_bytes: available }],
      },
    }),
  )
  await page.goto('/')
  const meter = page.getByRole('meter', { name: 'Available data storage' })
  await expect(page.getByText('Data space unknown')).toBeVisible()
  await expect(meter).toHaveCount(0)
  total = 1024
  available = 1025
  await page.reload()
  await expect(page.getByText('Data space unknown')).toBeVisible()
  await expect(meter).toHaveCount(0)
  available = 0
  await page.reload()
  await expect(meter).toHaveAttribute('aria-valuenow', '0')
})
