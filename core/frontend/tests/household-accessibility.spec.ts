import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'
import {
  LONG_DESCRIPTION,
  LONG_HOSTNAME,
  LONG_NAME,
  mockHouseholdBackend,
} from './household-fixtures'

// Household accessibility audit (UC-081): compact 390px, keyboard, long text,
// 200% text zoom and forced colors on the existing Home and Store UI.
// Synthetic fixtures only; no live installations or real disk measurements.

const evidenceEnabled = process.env.USECLOUD_HOUSEHOLD_ACCESSIBILITY_EVIDENCE === '1'
const evidenceDir = fileURLToPath(
  new URL('../../../docs/design/evidence/household-accessibility/', import.meta.url),
)

async function prepareHouseholdPage(page: Page, theme: 'light' | 'dark') {
  await preparePage(page, theme)
  await mockHouseholdBackend(page)
}

async function captureEvidence(page: Page, scenario: string) {
  if (!evidenceEnabled) return
  await mkdir(evidenceDir, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: join(evidenceDir, `${scenario}-${test.info().project.name}.png`),
    animations: 'disabled',
  })
}

async function assertNoHorizontalOverflow(page: Page) {
  const docOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(docOverflow).toBeLessThanOrEqual(1)
  const workspace = page.locator('[data-workspace]')
  if (await workspace.count()) {
    const wsOverflow = await workspace.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(wsOverflow).toBeLessThanOrEqual(1)
  }
}

// Chromium does not draw the :focus-visible ring for programmatic focus, so
// focus-indicator checks must reach the element through real keyboard Tab.
async function tabTo(page: Page, locator: Locator, max = 50): Promise<void> {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    if (await locator.evaluate((el) => el === document.activeElement)) return
  }
  throw new Error(`tabTo: ${max} Tab presses did not reach the target`)
}

async function runAxe(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual(
    [],
  )
}

// The audit targets the two meaningful sizes: compact 390px and desktop 1440px.
const auditProjects = new Set(['compact', 'desktop'])

test.describe('Household accessibility', () => {
  for (const theme of ['dark', 'light'] as const) {
    test(`Home long launcher name, keyboard and overflow ${theme}`, async ({ page }) => {
      test.skip(!auditProjects.has(test.info().project.name), 'audit targets compact and desktop')
      await prepareHouseholdPage(page, theme)
      await page.goto('/')
      const launcher = page
        .getByRole('navigation', { name: 'Desktop applications' })
        .getByRole('link', { name: LONG_NAME })
      await expect(launcher).toBeVisible()
      await expect(page.getByText('30 GB available', { exact: true })).toBeVisible()
      await assertNoHorizontalOverflow(page)
      await page.evaluate(() => document.fonts.ready)
      await runAxe(page)
      await captureEvidence(page, `home-${theme}`)

      // Keyboard: the launcher is reachable by Tab and activates with Enter.
      await tabTo(page, launcher)
      await expect(launcher).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/\/apps\/family-hub$/)
      await page.goBack()
      await expect(launcher).toBeVisible()

      // Keyboard: Technical details is a native disclosure operable with Enter.
      const details = page.getByText('Technical details', { exact: true })
      await details.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('region', { name: 'System widgets' })).toBeVisible()
      await expect(page.getByText(LONG_HOSTNAME)).toBeVisible()
      await assertNoHorizontalOverflow(page)
      await captureEvidence(page, `home-details-${theme}`)
      await page.keyboard.press('Enter')
      await expect(page.getByRole('region', { name: 'System widgets' })).toBeHidden()
    })

    test(`Store long catalog text, keyboard and overflow ${theme}`, async ({ page }) => {
      test.skip(!auditProjects.has(test.info().project.name), 'audit targets compact and desktop')
      await prepareHouseholdPage(page, theme)
      await page.goto('/store')
      const card = page.locator('[data-catalog-app="family-hub"]')
      await expect(card).toBeVisible()
      await expect(card.getByRole('heading', { name: LONG_NAME })).toBeVisible()
      await expect(card.getByText(LONG_DESCRIPTION)).toBeVisible()
      await assertNoHorizontalOverflow(page)
      await page.evaluate(() => document.fonts.ready)
      await runAxe(page)
      await captureEvidence(page, `store-${theme}`)

      // Keyboard: open the detail view and return with Back.
      const detailsButton = card.getByRole('button', { name: new RegExp(LONG_NAME) })
      await detailsButton.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('heading', { name: LONG_NAME })).toBeVisible()
      await expect(page.getByText('Requested access')).toBeVisible()
      await assertNoHorizontalOverflow(page)
      await captureEvidence(page, `store-detail-${theme}`)
      const back = page.getByRole('button', { name: 'All applications' })
      await back.focus()
      await page.keyboard.press('Enter')
      await expect(card).toBeVisible()
      await expect(detailsButton).toBeFocused()
    })
  }

  test('Home and Store survive 200% text zoom without horizontal overflow', async ({ page }) => {
    test.skip(!auditProjects.has(test.info().project.name), 'audit targets compact and desktop')
    await prepareHouseholdPage(page, 'dark')
    await page.goto('/')
    // Emulate 200% text zoom: the design is rem-based, so doubling the root font size scales type.
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await expect(page.getByText('30 GB available', { exact: true })).toBeVisible()
    await assertNoHorizontalOverflow(page)
    await page.evaluate(() => document.fonts.ready)
    await captureEvidence(page, 'home-zoom-200')

    await page.goto('/store')
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await expect(page.locator('[data-catalog-app="family-hub"]')).toBeVisible()
    await assertNoHorizontalOverflow(page)
    await page.evaluate(() => document.fonts.ready)
    await captureEvidence(page, 'store-zoom-200')
  })

  test('Home and Store keep a visible focus indicator in forced colors', async ({ page }) => {
    test.skip(!auditProjects.has(test.info().project.name), 'audit targets compact and desktop')
    await prepareHouseholdPage(page, 'dark')
    await page.emulateMedia({ forcedColors: 'active' })
    await page.goto('/')
    const launcher = page
      .getByRole('navigation', { name: 'Desktop applications' })
      .getByRole('link', { name: LONG_NAME })
    await tabTo(page, launcher)
    const outline = await launcher.evaluate((el) => {
      const style = getComputedStyle(el)
      return { width: style.outlineWidth, style: style.outlineStyle }
    })
    expect(outline.style).not.toBe('none')
    expect(parseFloat(outline.width)).toBeGreaterThanOrEqual(2)
    await page.evaluate(() => document.fonts.ready)
    await captureEvidence(page, 'home-forced-colors')

    await page.goto('/store')
    const search = page.getByRole('textbox', { name: 'Search applications' })
    await tabTo(page, search)
    const searchOutline = await search.evaluate((el) => {
      const style = getComputedStyle(el)
      return { width: style.outlineWidth, style: style.outlineStyle }
    })
    expect(searchOutline.style).not.toBe('none')
    await page.evaluate(() => document.fonts.ready)
    await captureEvidence(page, 'store-forced-colors')
  })
})
