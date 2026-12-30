import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'
test.use({ launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

async function fixture(page: Page, theme: string, role = 'admin') {
  await preparePage(page, theme)
  const state = {
    count: 0,
    status: 200,
    hold: undefined as Promise<void> | undefined,
    malformed: false,
  }
  const read = 'storage.shared.read'
  const apps = ['files', 'backup', 'legacy'].map((id, i) => ({
    manifest: {
      metadata: { id, name: i === 0 ? 'Files' : 'Archive', version: '1.0.0', author: 'Example' },
      permissions: i ? [read] : [read, 'network.lan'],
      runtime: { type: 'native' },
      navigation: { icon: 'apps', colorRole: 'primary' },
    },
    grants: i === 1 ? [] : [read],
    effectivePermissions: i === 1 ? [] : [read],
    trust: i === 2 ? 'signed' : 'unsigned',
    status: i === 2 ? 'failed' : 'running',
    publisherRevoked: i === 2 || undefined,
    updateSnapshot: String(i).repeat(64),
  }))
  await page.route('**/api/v1/session', (r) =>
    r.fulfill({ json: { id: 'fixture', username: 'Test', role } }),
  )
  await page.route('**/api/v1/apps', async (r) => {
    expect(r.request().method()).toBe('GET')
    state.count++
    await state.hold
    await r.fulfill({
      status: state.status,
      json:
        state.status === 200
          ? {
              systemApplications: [
                {
                  id: 'settings',
                  name: 'Settings',
                  route: '/settings',
                  icon: 'settings',
                  colorRole: 'primary',
                },
              ],
              applications: state.malformed
                ? [...apps.slice(0, 2), { ...apps[2], effectivePermissions: undefined }]
                : apps,
            }
          : { error: { message: 'unavailable' } },
    })
  })
  await page.goto('/settings?section=apps')
  await expect(
    page.getByRole('tabpanel').getByRole('heading', { name: 'Files', exact: true }),
  ).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return state
}
for (const theme of ['light', 'dark'])
  test('app access ' + theme, async ({ baseURL }, info) => {
    const project = info.project.name
    const types = project === 'compact' ? ['compact', 'small', 'root', 'zoom'] : [project]
    for (const type of types) {
      const edge = ['root', 'small', 'zoom'].includes(type)
      const ctx = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        executablePath: process.env.USECLOUD_CHROMIUM,
        headless: true,
        viewport: edge ? { width: 320, height: 844 } : info.project.use.viewport!,
        baseURL,
        reducedMotion: 'reduce',
        locale: 'en-US',
        timezoneId: 'UTC',
      })
      try {
        const page = ctx.pages()[0]!
        if (type === 'zoom') {
          await page.goto('chrome://settings/appearance')
          await page
            .locator('select')
            .filter({ has: page.locator('option', { hasText: '200%' }) })
            .first()
            .selectOption({ label: '200%' })
        }
        const state = await fixture(page, theme)
        if (type === 'zoom')
          expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([160, 2])
        if (type === 'root')
          await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
        const panel = page.getByRole('region', { name: 'App access' })
        const shot = async (stage: string) => {
          expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
          await page.screenshot({
            path: info.outputPath(type + '-' + theme + '-' + stage + '.png'),
            animations: 'disabled',
          })
        }
        const reads = state.count
        await panel.getByRole('button', { name: 'Review access' }).press('Enter')
        await panel.getByLabel('Resource').selectOption('storage')
        await expect(panel.getByText('Publisher trust blocked')).toBeVisible()
        await expect(panel.getByText('Admin role · Included')).toHaveCount(1)
        await expect(panel.getByText('Requested only')).toBeVisible()
        await expect(panel.getByText(/3 requested · 2 granted/)).toBeVisible()
        await panel.evaluate((e) => e.scrollIntoView({ block: 'start' }))
        await shot('review')
        expect(
          (
            await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
              .analyze()
          ).violations.map((v) => v.id),
        ).toEqual([])
        const target = panel.getByRole('button', { name: 'Manage Archive · legacy' })
        await target.focus()
        await shot('blocked')
        expect(state.count).toBe(reads)
        await target.press('Enter')
        const summary = page
          .locator('details[open] > summary')
          .filter({ hasText: 'Application details and permissions' })
        await expect(summary).toBeFocused()
        await page.emulateMedia({ forcedColors: 'active' })
        await shot('manage')
        await panel.getByRole('button', { name: 'Close review' }).press('Enter')
        await expect(panel.getByLabel('Resource')).toHaveCount(0)
      } finally {
        await ctx.close()
      }
    }
  })
test('ordinary role has no app access report', async ({ page }) => {
  await fixture(page, 'light', 'user')
  await expect(page.getByRole('region', { name: 'App access' })).toHaveCount(0)
})
for (const status of [401, 403, 503, 200])
  test('registry failure clears access ' + status, async ({ page }) => {
    const state = await fixture(page, 'dark')
    const panel = page.getByRole('region', { name: 'App access' })
    await panel.getByRole('button', { name: 'Review access' }).click()
    await expect(panel.getByText('Admin role · Included')).toBeVisible()
    let release!: () => void
    state.hold = new Promise<void>((resolve) => {
      release = resolve
    })
    state.status = status
    state.malformed = status === 200
    await panel.getByRole('button', { name: 'Refresh' }).click()
    await expect(panel.getByText('Checking registry…')).toBeVisible()
    await expect(panel.getByText('Admin role · Included')).toHaveCount(0)
    release()
    await expect(
      page.getByText(
        status === 200
          ? /Access unconfirmed/
          : status === 503
            ? /Current application status could not be confirmed/
            : /Registry access denied/,
      ),
    ).toBeVisible()
    await expect(panel.getByText(/requested ·/)).toHaveCount(0)
  })
test('close while shared refresh is pending leaves the review closed', async ({ page }) => {
  const state = await fixture(page, 'light')
  const panel = page.getByRole('region', { name: 'App access' })
  await panel.getByRole('button', { name: 'Review access' }).press('Enter')
  let release!: () => void
  state.hold = new Promise<void>((resolve) => {
    release = resolve
  })
  const response = page.waitForResponse('**/api/v1/apps')
  await panel.getByRole('button', { name: 'Refresh' }).press('Enter')
  await expect(panel.getByText('Checking registry…')).toBeVisible()
  await panel.getByRole('button', { name: 'Close review' }).press('Enter')
  release()
  await response
  await expect(panel.getByRole('button', { name: 'Review access' })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await expect(panel.getByLabel('Resource')).toHaveCount(0)
})
