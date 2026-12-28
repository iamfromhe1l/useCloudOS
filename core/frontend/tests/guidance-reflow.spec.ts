import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, test } from '@playwright/test'

import { expectCopyFeedback } from './diagnostic-feedback'
import { preparePage } from './helpers'

test('Core guidance reflows at doubled text without losing controls', async ({ page }) => {
  await preparePage(page, 'light')
  async function check(target: Locator) {
    await expect(target).toBeVisible()
    const style = await page.addStyleTag({ content: 'html { font-size: 200% }' })
    await target.scrollIntoViewIfNeeded()
    await expect(target).toBeInViewport()
    expect(await target.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await style.evaluate((node) => node.parentNode?.removeChild(node))
  }
  await page.goto('/')
  await page.getByRole('button', { name: 'Open control center' }).press('Enter')
  const center = page.getByRole('dialog', { name: 'Control Center' })
  await center.getByRole('button', { name: 'How to install useCloudOS' }).press('Enter')
  await check(center.getByRole('definition').filter({ hasText: 'Install page as app' }))
  await page.keyboard.press('Escape')
  await page.goto('/settings?section=network')
  await page.getByText('Connect a phone at home').press('Enter')
  await check(page.getByRole('tabpanel'))
  await page.route('**/api/v1/sessions', (r) =>
    r.fulfill({
      json: {
        sessions: [
          {
            current: true,
            createdAt: '2026-10-14T09:00:00Z',
            lastSeenAt: '2026-10-14T19:00:00Z',
            expiresAt: '2026-10-15T09:00:00Z',
          },
        ],
      },
    }),
  )
  await page.goto('/settings?section=users')
  await check(page.getByRole('list', { name: 'Sessions at last check' }))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined } })
  })
  await page.goto('/settings?section=about')
  await page.getByRole('tab', { name: 'Device info' }).click()
  await page.getByRole('switch', { name: 'Developer mode' }).press('Space')
  await page.getByRole('tab', { name: 'About' }).click()
  await page.getByText('Core diagnostic summary', { exact: true }).press('Enter')
  await check(page.getByRole('region', { name: 'Core update status' }).locator('pre'))
  await page.addStyleTag({ content: 'html { font-size: 200% }' })
  const copy = page.getByRole('button', { name: 'Copy diagnostic summary' })
  await copy.press('Enter')
  await expectCopyFeedback(copy, page.getByText('Summary copied.'))
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([])
})
