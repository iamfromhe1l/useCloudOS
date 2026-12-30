import './store-inbox-session'

import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, test } from '@playwright/test'

import { setupInbox } from './store-inbox-fixture'
test.use({ launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })
for (const theme of ['light', 'dark'])
  test('catalog check ' + theme, async ({ baseURL }, info) => {
    const project = info.project.name
    for (const type of project === 'compact' ? ['compact', 'root', 'zoom', 'small'] : [project]) {
      const ctx = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        executablePath: process.env.USECLOUD_CHROMIUM,
        headless: true,
        viewport: type === project ? info.project.use.viewport! : { width: 320, height: 844 },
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
        const state = await setupInbox(page, theme)
        if (type === 'zoom')
          expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([160, 2])
        if (type === 'root')
          await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
        const panel = page.getByRole('region', { name: 'Catalog versions' })
        const shot = async (stage: string) => {
          expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
          await page.screenshot({
            path: info.outputPath(type + '-' + theme + '-' + stage + '.png'),
            animations: 'disabled',
          })
        }
        const before = state.requests.length
        await panel.getByRole('button', { name: 'Check versions' }).press('Enter')
        await expect(panel.getByText('2 newer in local catalog')).toBeVisible()
        await expect(panel.getByText(/1 new permission/)).toHaveCount(2)
        await shot('newer')
        await panel.getByRole('button', { name: 'All versions' }).press('Enter')
        for (const status of ['Trust blocked', 'Older', 'Same precedence'])
          await expect(panel.getByText(status)).toBeVisible()
        await shot('all')
        const search = page.getByLabel('Search applications', { exact: true })
        await search.fill('photos')
        const review = panel.getByRole('button', { name: 'Review Photos · photos' })
        await review.focus()
        await shot('review')
        expect(state.requests.slice(before).sort()).toEqual([
          'GET apps',
          'GET catalog',
          'GET session',
          'GET session',
        ])
        expect(
          (
            await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
              .analyze()
          ).violations.map((v) => v.id),
        ).toEqual([])
        await review.press('Enter')
        const back = page.getByRole('button', { name: 'Back to versions' })
        await expect(back).toBeFocused()
        await page.getByRole('button', { name: 'Compare update access' }).press('Enter')
        await expect(
          page.getByRole('region', { name: 'Update comparison' }).getByText('New request'),
        ).toBeVisible()
        await back.press('Enter')
        await expect(review).toBeFocused()
        await expect(search).toHaveValue('photos')
        await page.emulateMedia({ forcedColors: 'active' })
        await shot('forced')
      } finally {
        await ctx.close()
      }
    }
  })
test('ordinary account cannot open a version check', async ({ page }) => {
  const state = await setupInbox(page, 'light', 'user')
  await expect(page.getByRole('button', { name: 'Check versions' })).toHaveCount(0)
  expect(state.requests.every((r) => r.startsWith('GET'))).toBe(true)
})
for (const failure of ['role', '401', '403', '503', 'catalog'])
  test('invalidate versions on ' + failure, async ({ page }) => {
    const state = await setupInbox(page, 'dark')
    const panel = page.getByRole('region', { name: 'Catalog versions' })
    await panel.getByRole('button', { name: 'Check versions' }).click()
    await expect(panel.getByText('2 newer in local catalog')).toBeVisible()
    if (failure === 'role') state.role = 'user'
    else if (failure === 'catalog') state.catalog = 503
    else state.status = Number(failure)
    await panel.getByRole('button', { name: 'Check again' }).click()
    await expect(panel.getByText(/Versions unconfirmed/)).toBeVisible()
    await expect(panel.getByRole('button', { name: /Review/ })).toHaveCount(0)
    expect(state.requests.every((r) => r.startsWith('GET'))).toBe(true)
  })
test('discard delayed result after leaving Installed', async ({ page }) => {
  const state = await setupInbox(page, 'dark')
  let finish!: () => void
  state.hold = new Promise((r) => {
    finish = r
  })
  const started = page.waitForRequest('**/api/v1/catalog')
  const response = page.waitForResponse('**/api/v1/catalog')
  await page.getByRole('button', { name: 'Check versions' }).click()
  await started
  await page.getByRole('button', { name: 'All apps', exact: true }).click()
  finish()
  await response
  await page.getByRole('button', { name: 'Installed', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Check versions' })).toBeVisible()
  await expect(page.getByText(/newer in local catalog/)).toHaveCount(0)
})

test('rejects a replacement administrator after both reads', async ({ page }) => {
  await setupInbox(page, 'dark')
  let confirmations = 0
  await page.route('**/api/v1/session', (route) =>
    route.fulfill({ json: { role: 'admin', id: ++confirmations === 1 ? 'development' : 'other' } }),
  )
  const panel = page.getByRole('region', { name: 'Catalog versions' })
  await panel.getByRole('button', { name: 'Check versions' }).click()
  await expect(panel.getByText(/Versions unconfirmed/)).toBeVisible()
  expect(confirmations).toBe(2)
  await expect(panel.getByRole('button', { name: /Review/ })).toHaveCount(0)
})
for (const theme of ['dark', 'light'])
  for (const outcome of ['same', 'move', 'deny', 'timeout']) {
    test('poll focus ' + theme + ' ' + outcome, async ({ page }) => {
      await page.clock.install()
      const state = await setupInbox(page, theme)
      const panel = page.getByRole('region', { name: 'Catalog versions' })
      const again = panel.getByRole('button', { name: 'Check again' })
      const review = panel.getByRole('button', { name: 'Review Photos · photos' })
      await panel.getByRole('button', { name: 'Check versions' }).press('Enter')
      await review.focus()
      let release!: () => void
      const held = new Promise<void>((r) => {
        release = r
      })
      await page.route(
        '**/api/v1/apps',
        async (route) => {
          await held
          await route.fallback()
        },
        { times: 1 },
      )
      const started = page.waitForRequest('**/api/v1/apps')
      await page.clock.fastForward(30001)
      await started
      try {
        await expect(review).toHaveCount(0)
        await expect(again).toBeFocused()
        const field = page.getByLabel('Search applications', { exact: true })
        if (outcome === 'move') await field.focus()
        if (outcome === 'deny') state.status = 403
        if (outcome === 'timeout') {
          await page.clock.fastForward(15001)
          await expect(again).toBeEnabled()
        }
        const done = page.waitForResponse('**/api/v1/apps')
        release()
        await done
        if (outcome === 'same' || outcome === 'move') {
          await expect(review).toBeVisible()
          await expect(outcome === 'move' ? field : review).toBeFocused()
        } else {
          await expect(panel.getByText(/Versions unconfirmed/)).toBeVisible()
          await expect(again).toBeFocused()
          await expect(review).toHaveCount(0)
        }
      } finally {
        release()
      }
    })
  }
