import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, test } from '@playwright/test'

import { fixture } from './app-access-fixture'
test.use({ launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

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
        const requested = panel.getByText('Requested only')
        await requested.evaluate((e) => e.scrollIntoView({ block: 'center' }))
        await shot('requested')
        expect(
          await requested.evaluate((e) => {
            const text = e.lastChild!
            const word = document.createRange()
            word.setStart(text, 0)
            word.setEnd(text, 'Requested'.length)
            return word.getClientRects().length
          }),
        ).toBe(1)
        const target = panel.getByRole('button', { name: 'Manage Archive · legacy' })
        await target.focus()
        await shot('blocked')
        expect(state.count).toBe(reads + 1)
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
for (const theme of ['dark', 'light'])
  for (const status of theme === 'dark' ? [401, 403, 503, 200] : [403, 503])
    test('registry failure clears access ' + status + ' ' + theme, async ({ page }, info) => {
      const state = await fixture(page, theme)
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
      if (status === 403 || status === 503) {
        await expect(page.getByRole('heading', { name: 'Apps', exact: true })).toBeFocused()
        await page.screenshot({
          path: info.outputPath(info.project.name + '-' + theme + '-' + status + '.png'),
          animations: 'disabled',
        })
        await page.keyboard.press('Tab')
        await expect(page.getByRole('link', { name: 'App status' })).toBeFocused()
      }
    })
test('close while shared refresh is pending leaves the review closed', async ({ page }) => {
  const state = await fixture(page, 'light')
  const panel = page.getByRole('region', { name: 'App access' })
  await panel.getByRole('button', { name: 'Review access' }).press('Enter')
  await expect(panel.getByLabel('Resource')).toBeVisible()
  let release!: () => void
  state.hold = new Promise<void>((resolve) => {
    release = resolve
  })
  const started = page.waitForRequest('**/api/v1/apps')
  const response = page.waitForResponse('**/api/v1/apps')
  await panel.getByRole('button', { name: 'Refresh' }).press('Enter')
  await expect(panel.getByText('Checking registry…')).toBeVisible()
  await started
  await panel.getByRole('button', { name: 'Close review' }).press('Enter')
  release()
  await response
  await expect(panel.getByRole('button', { name: 'Review access' })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await expect(panel.getByLabel('Resource')).toHaveCount(0)
})

for (const source of ['install', 'update'] as const)
  test('revoke write after ' + source + ' without granting read', async ({ page }, info) => {
    const mutations: unknown[] = []
    page.on('request', (request) => {
      if (request.method() !== 'GET' && request.url().includes('/api/v1/apps/'))
        mutations.push([request.method(), new URL(request.url()).pathname, request.postData()])
    })
    await fixture(page, 'light', 'admin', source)
    await page.getByRole('button', { name: 'Review access' }).click()
    await expect(page.getByText(/Access unconfirmed/)).toBeVisible()
    await page.getByText('Application details and permissions', { exact: true }).first().click()
    const controls = page.locator('details[open]').getByRole('switch')
    await expect(controls).toHaveCount(source === 'install' ? 1 : 2)
    const read = controls.first()
    const write = controls.last()
    if (source === 'update') await expect(read).not.toBeChecked()
    await expect(write).toBeChecked()
    await write.focus()
    await page.screenshot({
      path: info.outputPath(
        info.project.name + (source === 'install' ? '-write-manifest.png' : '-write-only.png'),
      ),
      animations: 'disabled',
    })
    expect(mutations).toEqual([])
    await write.press('Space')
    await expect(write).not.toBeChecked()
    if (source === 'update') await expect(read).not.toBeChecked()
    expect(mutations).toEqual([
      ['PUT', '/api/v1/apps/files/permissions/storage.shared.write', '{"granted":false}'],
    ])
  })

for (const change of ['user', 'different admin', '401', '403', '503', 'late user']) {
  test('access confirmation rejects ' + change, async ({ page }) => {
    const state = await fixture(page, 'light')
    const panel = page.getByRole('region', { name: 'App access' })
    await panel.getByRole('button', { name: 'Review access' }).click()
    await expect(panel.getByText('Admin role · Included')).toBeVisible()
    const before = state.count
    let checks = 0
    await page.route('**/api/v1/session', (route) => {
      checks++
      const role = change === 'user' || (change === 'late user' && checks === 2) ? 'user' : 'admin'
      return route.fulfill({
        status: Number(change) || 200,
        json: { id: change === 'different admin' ? 'other' : 'fixture', role },
      })
    })
    await panel.getByRole('button', { name: 'Refresh' }).click()
    await expect(panel.getByText(/Access unconfirmed/)).toBeVisible()
    await expect(panel.getByText(/Administrator role|Admin role|requested ·/)).toHaveCount(0)
    expect(checks).toBe(change === 'late user' ? 2 : 1)
    expect(state.count).toBe(before + (change === 'late user' ? 1 : 0))
  })
}
