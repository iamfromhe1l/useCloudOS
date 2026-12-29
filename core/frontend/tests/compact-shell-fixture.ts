import { expect, type Page } from '@playwright/test'

import { assertShellGeometry } from './helpers'
import { assertTextFits } from './household-accessibility-geometry'

export function isCompact(page: Page) {
  return (page.viewportSize()?.width ?? 1440) < 600
}

export function compactLauncher(page: Page) {
  return page
    .getByRole('banner', { name: 'System bar' })
    .getByRole('button', { name: 'Applications', exact: true })
}

export async function openCompactLauncher(page: Page) {
  const trigger = compactLauncher(page)
  await expect(trigger).toBeEnabled()
  await trigger.focus()
  await page.keyboard.press('Enter')
  const menu = page.getByRole('menu', { name: 'Applications' })
  await expect(menu).toBeVisible()
  return menu
}

export async function closeApplication(page: Page, name: string) {
  if (isCompact(page)) {
    const menu = await openCompactLauncher(page)
    const close = menu.getByRole('menuitem', { name: 'Close application', exact: true })
    await close.focus()
    await page.keyboard.press('Enter')
  } else {
    await page.getByRole('button', { name: 'Close ' + name, exact: true }).click()
  }
  await expect(page).toHaveURL(/\/$/)
}

export async function assertCompactChrome(page: Page) {
  await expect(page.locator('[data-dock]')).toHaveCount(0)
  await expect(page.locator('[data-window-titlebar]')).toHaveCount(0)
  const bar = page.getByRole('banner', { name: 'System bar' })
  const targets = [
    bar.getByRole('link', { name: 'Open Home' }),
    compactLauncher(page),
    bar.getByRole('button', { name: 'Open control center' }),
  ]
  const box = (await bar.boundingBox())!
  for (const target of targets) {
    await expect(target).toBeInViewport({ ratio: 1 })
    const r = (await target.boundingBox())!
    expect(r.width).toBeGreaterThanOrEqual(44)
    expect(r.height).toBeGreaterThanOrEqual(44)
    expect(r.x).toBeGreaterThanOrEqual(box.x)
    expect(r.x + r.width).toBeLessThanOrEqual(box.x + box.width)
    expect(r.y).toBeGreaterThanOrEqual(box.y)
    expect(r.y + r.height).toBeLessThanOrEqual(box.y + box.height)
  }
  // Track the actual controls: the left grid cell can fit while its children
  // escape, and display:contents has no box when the clock moves below.
  const clock = bar.locator('time')
  await expect(clock).toBeInViewport({ ratio: 1 })
  const [home, launcher, center, time] = await Promise.all(
    [...targets, clock].map(async (control) => {
      expect(await control.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      return control.evaluate((el) => {
        const { left, right, top, bottom } = el.getBoundingClientRect()
        return { left, right, top, bottom }
      })
    }),
  )
  expect(home!.right).toBeLessThanOrEqual(launcher!.left)
  expect(launcher!.right).toBeLessThanOrEqual(center!.left)
  expect(time!.bottom).toBeLessThanOrEqual(box.y + box.height)
  if (time!.top >= launcher!.bottom) {
    expect(time!.top).toBeGreaterThanOrEqual(Math.max(home!.bottom, center!.bottom))
  } else {
    const regions = await bar.evaluate((el) =>
      Array.from(el.children, (c) => {
        const r = c.getBoundingClientRect()
        return { left: r.left, right: r.right }
      }),
    )
    expect(regions[0]!.right).toBeLessThanOrEqual(regions[1]!.left)
    expect(regions[1]!.right).toBeLessThanOrEqual(regions[2]!.left)
    expect(launcher!.right).toBeLessThanOrEqual(time!.left)
    expect(time!.right).toBeLessThanOrEqual(center!.left)
  }
  await assertShellGeometry(page)
}

export async function openShellApplication(page: Page, name: string) {
  if (isCompact(page)) {
    const menu = await openCompactLauncher(page)
    const item = menu.getByRole('menuitem', { name: new RegExp('^' + name + '(?: |$)') })
    await item.focus()
    await page.keyboard.press('Enter')
  } else {
    await page
      .getByRole('toolbar', { name: 'Application launcher' })
      .getByRole('link', { name, exact: true })
      .click()
  }
}

export async function assertCompactCloseMenu(page: Page) {
  await assertCompactChrome(page)
  const menu = await openCompactLauncher(page)
  await expect(menu.getByRole('menuitem', { name: 'Close application' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(compactLauncher(page)).toBeFocused()
}

export async function assertCompactApplicationOrder(page: Page, names: string[]) {
  const trigger = compactLauncher(page)
  for (let i = 0; i < 40 && !(await trigger.evaluate((el) => el.matches(':focus'))); i++)
    await page.keyboard.press('Tab')
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Enter')
  const menu = page.getByRole('menu', { name: 'Applications' })
  await page.keyboard.press('Home')
  for (const [index, name] of names.entries()) {
    const item = menu.getByRole('menuitem', { name: new RegExp('^' + name) })
    await expect(item).toBeFocused()
    await expect(item).toBeInViewport({ ratio: 0.9 })
    if (name.length < 40) await assertTextFits(item.getByText(name, { exact: true }))
    if (index < names.length - 1) await page.keyboard.press('ArrowDown')
  }
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
}
