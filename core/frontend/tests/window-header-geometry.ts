import { expect, type Page } from '@playwright/test'

import { assertShellGeometry } from './helpers'

export async function checkWindow(page: Page) {
  const frame = page.locator('[data-app-window]')
  const title = frame.getByRole('heading', { name: 'Containers', exact: true })
  await expect(title).toBeVisible()
  const header = frame.locator('header').first()
  await expect(header).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(header).toHaveCSS('background-image', 'none')
  await expect(header).toHaveCSS('border-bottom-width', '1px')
  await expect(header).not.toHaveCSS('border-bottom-color', 'rgba(0, 0, 0, 0)')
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
    const dock = document.querySelector('[role=toolbar][aria-label="Application launcher"]')!
    const d = dock.getBoundingClientRect()
    const header = el.querySelector('header')!
    const headerStyle = getComputedStyle(header)
    return {
      titleAdjacent: t.left >= i.right - 1 && t.left - i.right <= 24,
      titleSeparate: t.bottom <= i.top + 1 && t.left >= r.left,
      textInside:
        t.left >= block.left - 1 &&
        t.right <= block.right + 1 &&
        t.top >= block.top - 1 &&
        t.bottom <= block.bottom + 1,
      rootFont: getComputedStyle(document.documentElement).fontSize,
      viewportWidth: innerWidth,
      dockBottom: innerHeight - d.bottom,
      windowDockGap: d.top - r.bottom,
      headerPadding: parseFloat(headerStyle.paddingInlineStart),
      headerDivider: headerStyle.borderBottomWidth,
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
  const rem = parseFloat(value.rootFont)
  const compact = value.viewportWidth < 600
  expect(value.inset).toBeCloseTo(rem * (compact ? 0.75 : 1), 1)
  expect(value.headerPadding + 1).toBeCloseTo(value.inset, 1)
  expect(value.dockBottom).toBeCloseTo(rem * (compact ? 0.125 : 0.75), 1)
  expect(value.windowDockGap).toBeCloseTo(rem * (compact ? 0.5 : 0.75), 1)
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
