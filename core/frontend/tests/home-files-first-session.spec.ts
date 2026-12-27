import { readFileSync } from 'node:fs'

import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from './helpers'

const manifest = parse(
  readFileSync(new URL('../../../apps/files/manifest/manifest.yaml', import.meta.url), 'utf8'),
)

for (const theme of ['light', 'dark']) {
  test('Home guides the first Files session in ' + theme, async ({ page }) => {
    await preparePage(page, theme)
    let state = 'missing'
    await page.route('**/api/v1/apps', (route) =>
      state === 'unknown'
        ? route.fulfill({ status: 503, body: 'Unavailable' })
        : route.fulfill({
            json: {
              systemApplications: [],
              applications: state === 'missing' ? [] : [{ manifest, status: state }],
            },
          }),
    )
    await page.goto('/')
    await expect(page.getByText('Files is not installed.')).toBeVisible()
    await expect(page.getByText('Household archive')).toHaveCount(0)
    await page.getByRole('link', { name: 'Find Files in Store' }).click()
    await expect(page).toHaveURL(/\/store$/)

    state = 'failed'
    await page.goto('/')
    await expect(page.getByText('Files is installed but unavailable.')).toBeVisible()
    await expect(page.getByText('Household archive')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Find Files in Store' })).toHaveCount(0)
    state = 'unknown'
    await page.getByRole('button', { name: 'Retry Files status' }).click()
    await expect(page.getByText('Files status could not be confirmed.')).toBeVisible()
    await expect(page.getByText('Household archive')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Find Files in Store' })).toHaveCount(0)
    state = 'running'
    const retry = page.getByRole('button', { name: 'Retry Files status' })
    await retry.focus()
    await retry.press('Enter')
    await expect(page.getByRole('link', { name: 'Browse files' })).toBeFocused()
    await expect(page.getByRole('link', { name: 'Browse files' })).toHaveAttribute(
      'href',
      '/apps/files',
    )
  })
}
