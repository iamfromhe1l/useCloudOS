import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, type Locator, type Page, test } from '@playwright/test'

import { assertCompactChrome, openCompactLauncher } from './compact-shell-fixture'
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

test('compact shell targets remain reachable at 200% text without a second bar', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'compact')
  await preparePage(page, 'dark')
  await page.goto('/apps/containers')
  await expect(page.getByText('example-container', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Containers', exact: true })).toBeVisible()
  for (const scale of [100, 200]) {
    await page.addStyleTag({ content: 'html {font-size:' + scale + '% !important}' })
    await assertCompactChrome(page)
    const menu = await openCompactLauncher(page)
    await expect(menu.getByRole('menuitem', { name: /^Containers/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await page.keyboard.press('Escape')
    await capture(page, 'compact-shell-' + scale)
  }
})
