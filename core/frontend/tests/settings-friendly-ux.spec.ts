import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

async function evidence(page: Page, project: string, theme: string, state: string) {
  await assertShellGeometry(page)
  const violations = (await new AxeBuilder({ page }).analyze()).violations
  expect(violations.filter((item) => ['serious', 'critical'].includes(item.impact ?? ''))).toEqual(
    [],
  )
  if (process.env.USECLOUD_SETTINGS_EVIDENCE) {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: resolve(
        process.env.USECLOUD_SETTINGS_EVIDENCE,
        project + '-' + theme + '-' + state + '.png',
      ),
      animations: 'disabled',
    })
  }
}

const sections = [
  'Appearance',
  'Apps',
  'Storage',
  'Account & trust',
  'Accessibility',
  'Device info',
  'About',
  'Network (later)',
]

for (const theme of ['light', 'dark']) {
  test(`Settings household hierarchy ${theme}`, async ({ page }, info) => {
    await preparePage(page, theme)
    await page.route('**/api/v1/sessions', (route) => {
      expect(route.request().method()).toBe('GET')
      return route.fulfill({
        json: {
          sessions: [
            {
              id: 'synthetic-session',
              current: true,
              createdAt: '2026-10-14T12:00:00Z',
              expiresAt: '2026-10-15T12:00:00Z',
              lastSeenAt: '2026-10-14T12:00:00Z',
            },
          ],
        },
      })
    })
    await page.route('**/api/v1/publishers', (route) => {
      expect(route.request().method()).toBe('GET')
      return route.fulfill({ json: { publishers: [] } })
    })
    await page.goto('/settings')
    const nav = page.getByRole('tablist', { name: 'Settings sections' })
    await expect(nav.getByRole('tab')).toHaveText(sections)
    await expect(nav.getByRole('tab', { name: 'Appearance', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(page.getByRole('button', { name: 'Choose image' })).toBeEnabled()
    await evidence(page, info.project.name, theme, 'appearance')
    const appearance = nav.getByRole('tab', { name: 'Appearance', exact: true })
    await appearance.focus()
    await page.keyboard.press(info.project.name === 'compact' ? 'ArrowRight' : 'ArrowDown')
    await expect(nav.getByRole('tab', { name: 'Apps', exact: true })).toBeFocused()
    await expect(page).toHaveURL(/section=apps$/)
    await nav.getByRole('tab', { name: 'Account & trust', exact: true }).click()
    await expect(page).toHaveURL(/section=users$/)
    await expect(page.getByRole('heading', { name: 'Account security' })).toBeVisible()
    const publisher = page.getByRole('region', { name: 'Application publisher trust' })
    await expect(publisher.getByRole('heading', { name: 'Publisher trust' })).toBeVisible()
    await expect(
      publisher.getByText(/Trusting a key allows its native and embedded code to run/),
    ).toBeVisible()
    await expect(publisher.getByRole('button', { name: 'Trust publisher key' })).toBeDisabled()
    await expect(page.getByText('Current session')).toBeVisible()
    await evidence(page, info.project.name, theme, 'account')
    const trustAction = publisher.getByRole('button', { name: 'Trust publisher key' })
    await trustAction.scrollIntoViewIfNeeded()
    await expect(trustAction).toBeInViewport({ ratio: 1 })
    await expect(trustAction).toBeDisabled()
    await evidence(page, info.project.name, theme, 'publisher')
    await nav.getByRole('tab', { name: 'Device info', exact: true }).click()
    await expect(page).toHaveURL(/section=system$/)
    await expect(page.getByRole('heading', { name: 'Device information' })).toBeVisible()
    await expect(page.getByText('usecloud-dev', { exact: true })).toBeVisible()
    await expect(page.getByText('Kernel', { exact: true })).toBeHidden()
    await evidence(page, info.project.name, theme, 'device')
    const details = page.getByText('Technical details', { exact: true })
    await details.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Kernel', { exact: true })).toBeVisible()
    await expect(page.getByText('Architecture', { exact: true })).toBeVisible()
    await evidence(page, info.project.name, theme, 'device-details')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Kernel', { exact: true })).toBeHidden()
    await nav.getByRole('tab', { name: 'Network (later)', exact: true }).click()
    await expect(page).toHaveURL(/section=network$/)
    await expect(page.getByText('Coming later. This capability is not enabled yet.')).toBeVisible()
    await evidence(page, info.project.name, theme, 'network')
    await page.goBack()
    await expect(page).toHaveURL(/section=system$/)
    await expect(page.getByRole('heading', { name: 'Device information' })).toBeVisible()
    await page.goto('/settings?section=about')
    await expect(nav.getByRole('tab', { name: 'About', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    const tab = nav.getByRole('tab', { name: 'About', exact: true })
    const tabBox = await tab.boundingBox()
    const navBox = await nav.boundingBox()
    expect(tabBox!.x).toBeGreaterThanOrEqual(navBox!.x - 1)
    expect(tabBox!.x + tabBox!.width).toBeLessThanOrEqual(navBox!.x + navBox!.width + 1)
    await expect(page.getByRole('heading', { name: 'About useCloudOS' })).toBeVisible()
  })
}
