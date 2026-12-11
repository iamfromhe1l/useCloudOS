import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'

import { assertCompactApplicationOrder, compactLauncher, isCompact } from './compact-shell-fixture'
import { preparePage } from './helpers'
import { registerHomeLauncherReflowTests } from './home-launcher-reflow'
import {
  assertContentReachable,
  assertOrderedDockControls,
  assertTextFits,
} from './household-accessibility-geometry'
import {
  LONG_DESCRIPTION,
  LONG_HOSTNAME as HOST,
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
  const panel = page.locator('[data-app-window] > div')
  if (await panel.count())
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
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
  registerHomeLauncherReflowTests()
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
      await tabTo(page, details)
      await expect(details).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('region', { name: 'System widgets' })).toBeVisible()
      await expect(page.getByLabel('System widgets').getByText(HOST, { exact: true })).toBeVisible()
      await assertNoHorizontalOverflow(page)
      await runAxe(page)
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
      await tabTo(page, detailsButton)
      await expect(detailsButton).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('heading', { name: LONG_NAME })).toBeVisible()
      await expect(page.getByText('Requested access')).toBeVisible()
      await assertNoHorizontalOverflow(page)
      await runAxe(page)
      await captureEvidence(page, `store-detail-${theme}`)
      const back = page.getByRole('button', { name: 'All applications' })
      await tabTo(page, back)
      await expect(back).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(card).toBeVisible()
      await expect(detailsButton).toBeFocused()
    })
  }

  test('Home and Store enlarged text keeps essential controls reachable', async ({ page }) => {
    test.skip(!auditProjects.has(test.info().project.name), 'audit targets compact and desktop')
    await prepareHouseholdPage(page, 'dark')
    await page.goto('/')
    // Root font-size emulation, not full browser zoom.
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    const launcher = page
      .getByRole('navigation', { name: 'Desktop applications' })
      .getByRole('link', { name: LONG_NAME })
    await expect(page.getByText('30 GB available', { exact: true })).toBeVisible()
    await assertNoHorizontalOverflow(page)
    await runAxe(page)
    await captureEvidence(page, 'home-zoom-200')
    await tabTo(page, launcher)
    await expect(launcher).toBeFocused()
    await expect(launcher).toBeInViewport({ ratio: 1 })
    await assertTextFits(launcher.locator(':scope > span').last())
    if (isCompact(page))
      await expect(compactLauncher(page)).toHaveAccessibleDescription('Current application: Home')
    else await assertTextFits(page.getByRole('banner').getByText('Home', { exact: true }))
    await assertContentReachable(page.getByText('30 GB available', { exact: true }))
    const details = page.getByText('Technical details', { exact: true })
    await tabTo(page, details)
    await expect(details).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Enter')
    await expect(page.getByRole('region', { name: 'System widgets' })).toBeVisible()
    await runAxe(page)
    await assertContentReachable(page.getByLabel('System widgets').getByText(HOST, { exact: true }))
    await captureEvidence(page, 'home-zoom-200-details')
    await page.keyboard.press('Enter')
    if (isCompact(page)) {
      await assertCompactApplicationOrder(page, ['Home', 'Settings', 'Store', LONG_NAME])
    } else {
      const dock = page.getByRole('toolbar', { name: 'Application launcher' })
      await assertOrderedDockControls(dock)
      const home = dock.getByRole('link', { name: 'Home', exact: true })
      await tabTo(page, home)
      await expect(home).toBeInViewport({ ratio: 1 })
      for (const name of ['Settings', 'Store', LONG_NAME]) {
        await page.keyboard.press('ArrowRight')
        const item = dock.getByRole('link', { name, exact: true })
        await expect(item).toBeFocused()
        await expect(item).toBeInViewport({ ratio: 1 })
      }
      await page.keyboard.press('ArrowRight')
      const actions = dock.getByRole('button', { name: 'Application actions' })
      await expect(actions).toBeFocused()
      await expect(actions).toBeInViewport({ ratio: 1 })
    }
    await captureEvidence(page, 'home-zoom-200-dock')

    await page.goto('/store')
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    const card = page.locator('[data-catalog-app="family-hub"]')
    await expect(card).toBeVisible()
    await assertNoHorizontalOverflow(page)
    const search = page.getByRole('textbox', { name: 'Search applications' })
    await tabTo(page, search)
    await expect(search).toBeInViewport({ ratio: 1 })
    if (isCompact(page))
      await expect(compactLauncher(page)).toHaveAccessibleDescription('Current application: Store')
    else await assertTextFits(page.getByRole('banner').getByText('Store', { exact: true }))
    if (test.info().project.name === 'compact')
      await expect(page.getByText('Search applications', { exact: true })).toBeInViewport({
        ratio: 1,
      })
    await runAxe(page)
    await captureEvidence(page, 'store-zoom-200')
    const detailsButton = card.getByRole('button', { name: new RegExp(LONG_NAME) })
    await tabTo(page, detailsButton)
    await expect(detailsButton).toBeFocused()
    await expect(detailsButton).toBeInViewport()
    await captureEvidence(page, 'store-zoom-200-catalog')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Requested access')).toBeVisible()
    await assertNoHorizontalOverflow(page)
    await runAxe(page)
    const open = page.getByRole('link', { name: 'Open', exact: true })
    await tabTo(page, open)
    await expect(open).toBeInViewport({ ratio: 1 })
    await captureEvidence(page, 'store-zoom-200-actions')
    const back = page.getByRole('button', { name: 'All applications' })
    await tabTo(page, back)
    await expect(back).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Enter')
    await expect(detailsButton).toBeFocused()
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
    await runAxe(page)
    await captureEvidence(page, 'home-forced-colors')

    await page.goto('/store')
    const search = page.getByRole('textbox', { name: 'Search applications' })
    await tabTo(page, search)
    const searchOutline = await search.evaluate((el) => {
      const style = getComputedStyle(el)
      return { width: style.outlineWidth, style: style.outlineStyle }
    })
    expect(searchOutline.style).not.toBe('none')
    expect(parseFloat(searchOutline.width)).toBeGreaterThanOrEqual(2)
    await page.evaluate(() => document.fonts.ready)
    await runAxe(page)
    await captureEvidence(page, 'store-forced-colors')
  })
})
