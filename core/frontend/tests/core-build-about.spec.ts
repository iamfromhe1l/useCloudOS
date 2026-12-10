import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

const theme = process.env.USECLOUD_BUILD_THEME === 'light' ? 'light' : 'dark'

async function capture(page: Page, state: string) {
  if (process.env.USECLOUD_BUILD_EVIDENCE !== '1') return
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: test.info().outputPath(`core-build-${state}-${theme}.png`),
    animations: 'disabled',
  })
}

test('About distinguishes running build, unavailable version and retry', async ({ page }) => {
  await preparePage(page, theme)
  let attempts = 0
  let recovered = false
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/version', async (route) => {
    expect(route.request().method()).toBe('GET')
    attempts++
    if (!recovered) {
      await gate
      return route.fulfill({ status: 503, json: { error: { message: 'Fixture failure' } } })
    }
    return route.fulfill({
      json: { version: 'v0.4.0-rc.1', commit: '299a433e11d5', build_time: 'unknown' },
    })
  })

  await page.goto('/settings?section=about')
  try {
    await expect(page.getByText('Reading the running Core build…')).toBeVisible()
    await expect(page.getByText('Native Linux cloud-core')).toBeVisible()
    await capture(page, 'loading')
  } finally {
    release()
  }
  await expect(page.getByText('Could not read the running Core build.')).toBeVisible()
  await expect(page.getByText('Fixture failure')).toHaveCount(0)
  await capture(page, 'error')
  const attemptsBeforeRetry = attempts
  recovered = true
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText('v0.4.0-rc.1')).toBeVisible()
  await expect(page.getByText('299a433e11d5')).toBeVisible()
  await expect(page.getByText('Not recorded')).toBeVisible()
  expect(attempts).toBe(attemptsBeforeRetry + 1)
  await assertShellGeometry(page)
  await capture(page, 'success')
  const { violations } = await new AxeBuilder({ page })
    .include('[data-app-window]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual(
    [],
  )
})

test('About labels a development build without generating missing metadata', async ({ page }) => {
  await preparePage(page, theme)
  await page.route('**/api/v1/version', (route) =>
    route.fulfill({ json: { version: 'dev', commit: 'unknown', build_time: 'unknown' } }),
  )
  await page.goto('/settings?section=about')
  await expect(page.getByText('dev', { exact: true })).toBeVisible()
  await expect(page.getByText('Not recorded', { exact: true })).toHaveCount(2)
  await capture(page, 'dev')
})
