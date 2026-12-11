import { mkdir } from 'node:fs/promises'
import path from 'node:path'

import { expect } from '@playwright/test'
import { chromium } from 'playwright'

const browser = await chromium.launch({
  executablePath: process.env.USECLOUD_CHROMIUM ?? '/usr/bin/chromium',
})
const out = path.resolve(process.argv[2] ?? '/tmp/usecloud-selectable-evidence')
await mkdir(out, { recursive: true })

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
    forcedColors: 'active',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  await page.goto((process.env.GEOMETRY_FIXTURE_URL ?? 'http://127.0.0.1:4183') + '/?slots=body')
  const control = page.getByRole('button', { name: 'Selectable action' })
  await expect(control).toBeVisible()
  const read = () =>
    control.evaluate((el) => {
      const s = globalThis.getComputedStyle(el)
      const { width, height } = el.getBoundingClientRect()
      return {
        width,
        height,
        border: s.borderTopWidth,
        style: s.borderTopStyle,
        fg: s.color,
        bg: s.backgroundColor,
        outline: s.outlineStyle,
        offset: s.outlineOffset,
      }
    })
  for (let i = 0; i < 20 && !(await control.evaluate((el) => el.matches(':focus-visible'))); i++)
    await page.keyboard.press('Tab')
  await expect(control).toBeFocused()
  const off = await read()
  await expect(control).toHaveAttribute('aria-pressed', 'false')
  expect(off.border).toBe('3px')
  expect(off.style).toBe('solid')
  expect(off.outline).toBe('solid')
  expect(parseFloat(off.offset)).toBeGreaterThan(0)
  await page.keyboard.press('Space')
  await expect(control).toHaveAttribute('aria-pressed', 'true')
  const on = await read()
  expect(on.border).toBe('3px')
  expect(on.style).toBe('double')
  expect(on.width).toBe(off.width)
  expect(on.height).toBe(off.height)
  expect(on.outline).toBe('solid')
  expect(on.fg).toBe('rgb(255, 255, 255)')
  expect(on.bg).toBe('rgb(0, 0, 0)')
  await page.screenshot({ path: path.join(out, 'selected-focused.png') })
  await page.keyboard.press('Tab')
  await expect(control).not.toBeFocused()
  const unfocused = await read()
  expect(unfocused.style).toBe('double')
  expect(unfocused.outline).toBe('none')
  expect(unfocused.width).toBe(on.width)
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Space')
  await expect(control).toHaveAttribute('aria-pressed', 'false')
  const again = await read()
  expect(again).toEqual(off)
  await page.screenshot({ path: path.join(out, 'unselected-focused.png') })
  console.log(JSON.stringify({ off, on, unfocused, again }, null, 2))
} finally {
  await browser.close()
}
