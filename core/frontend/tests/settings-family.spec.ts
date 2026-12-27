import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

const familyPath = '/api/v1/family/members'
async function fixture(page: Page, baseURL: string | undefined, theme: string) {
  const unexpected: string[] = []
  await page.route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === baseURL && request.method() === 'GET' && !url.pathname.startsWith('/api/'))
      return route.continue()
    unexpected.push(request.method() + ' ' + url.pathname)
    return route.abort()
  })
  await preparePage(page, theme)
  await page.route('**/api/v1/sessions', (route) => route.fulfill({ json: { sessions: [] } }))
  await page.route('**/api/v1/publishers', (route) => route.fulfill({ json: { publishers: [] } }))
  return unexpected
}
for (const theme of ['light', 'dark'] as const) {
  test(
    'authenticated synthetic Settings family journey ' + theme,
    async ({ page, baseURL }, info) => {
      const unexpected = await fixture(page, baseURL, theme)
      let sam = false
      let failChange = false
      let unchanged = false
      let failRead = false
      let holdRead: Promise<void> | undefined
      const operations: string[] = []
      await page.route('**/api/v1/family/members**', async (route) => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        const method = request.method()
        operations.push(method + ' ' + path)
        if (method === 'GET' && path === familyPath) {
          await holdRead
          return failRead
            ? route.fulfill({
                status: 503,
                json: { error: { message: 'Synthetic list unavailable' } },
              })
            : route.fulfill({
                json: {
                  accounts: [
                    { id: 'core-account-river', name: 'River Example', member: true },
                    { id: 'core-account-sam', name: 'Sam Example', member: sam },
                  ],
                },
              })
        }
        expect(path).toBe(familyPath + '/core-account-sam')
        expect(['PUT', 'DELETE']).toContain(method)
        if (failChange)
          return route.fulfill({
            status: 503,
            json: { error: { message: 'Synthetic change unavailable' } },
          })
        if (!unchanged) sam = method === 'PUT'
        return route.fulfill({ status: 204 })
      })
      await page.goto('/settings')
      await page.getByRole('tab', { name: 'Account & trust', exact: true }).click()
      const entry = page.getByRole('link', { name: 'Manage family' })
      await expect(entry).toBeVisible()
      expect(operations).toEqual([])
      await entry.focus()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/section=users&view=family$/)
      const back = page.getByRole('link', { name: 'Back to Account & trust' })
      await expect(back).toBeFocused()
      const region = page.getByRole('region', { name: 'Family settings' })
      const capture = async (name: string) => {
        await page.evaluate(() => document.fonts.ready)
        await assertShellGeometry(page)
        const { violations } = await new AxeBuilder({ page })
          .include('[data-app-window]')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        expect(violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual(
          [],
        )
        await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
        expect(unexpected).toEqual([])
      }
      const enroll = region.getByRole('button', { name: 'Enroll Sam Example' })
      const exclude = region.getByRole('button', { name: 'Exclude Sam Example' })
      await expect(enroll).toBeVisible()
      await expect(region.getByText(/Enrollment does not share/)).toBeVisible()
      await expect(region.getByText('1 of 2 listed accounts in the family')).toBeVisible()
      await capture('confirmed')
      await page.keyboard.press('Tab')
      await expect(region.getByRole('button', { name: 'Exclude River Example' })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(enroll).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(region.getByRole('button', { name: 'Cancel' })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(enroll).toBeFocused()
      expect(operations).toEqual(['GET ' + familyPath])
      await page.keyboard.press('Enter')
      await expect(region.getByRole('button', { name: 'Cancel' })).toBeFocused()
      await page.keyboard.press('Tab')
      const confirm = region.getByRole('button', { name: 'Confirm enrollment' })
      await expect(confirm).toBeFocused()
      await capture('confirmation')
      let release!: () => void
      holdRead = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.keyboard.press('Enter')
      await expect(region.getByText('Waiting for membership confirmation…')).toBeVisible()
      await expect(region.getByText('Reading eligible accounts…')).toBeVisible()
      await expect(exclude).toHaveCount(0)
      await capture('waiting')
      release()
      holdRead = undefined
      await expect(exclude).toBeVisible()
      expect(operations).toEqual([
        'GET ' + familyPath,
        'PUT ' + familyPath + '/core-account-sam',
        'GET ' + familyPath,
      ])
      await expect(region.getByRole('status')).toContainText('Sam Example is now a family member.')
      await expect(region.getByText('2 of 2 listed accounts in the family')).toBeVisible()
      await capture('enrolled')
      failChange = true
      await exclude.click()
      await region.getByRole('button', { name: 'Confirm exclusion' }).click()
      await expect(region.getByRole('alert')).toContainText('Membership change not confirmed')
      await expect(exclude).toBeVisible()
      await capture('change-failed')
      failChange = false
      await region.getByRole('button', { name: 'Refresh list' }).click()
      await expect(exclude).toBeVisible()
      await exclude.click()
      await region.getByRole('button', { name: 'Confirm exclusion' }).click()
      await expect(enroll).toBeVisible()
      await expect(region.getByRole('status')).toContainText(
        'Sam Example is no longer a family member.',
      )
      await capture('excluded')
      unchanged = true
      await enroll.click()
      await confirm.click()
      await expect(region.getByRole('alert')).toContainText('Membership change not confirmed')
      await expect(region.getByText(/is now a family member/)).toHaveCount(0)
      const writes = operations.filter((op) => !op.startsWith('GET'))
      sam = true
      await region.getByRole('button', { name: 'Refresh list' }).click()
      await expect(exclude).toBeVisible()
      await expect(region.getByText(/is now a family member/)).toHaveCount(0)
      expect(operations.filter((op) => !op.startsWith('GET'))).toEqual(writes)
      sam = false
      await back.click()
      await expect(entry).toBeFocused()
      failRead = true
      await entry.click()
      await expect(region.getByRole('alert')).toContainText('Family information unavailable')
      await expect(region.getByText('No eligible accounts listed')).toHaveCount(0)
      await capture('unavailable')
      failRead = false
      await region.getByRole('button', { name: 'Retry' }).click()
      await expect(enroll).toBeVisible()
      await back.click()
      await expect(entry).toBeFocused()
      expect(unexpected).toEqual([])
    },
  )
}

test('unconfirmed and ordinary session does not request family administration', async ({
  page,
  baseURL,
}, info) => {
  test.skip(info.project.name !== 'compact')
  const unexpected = await fixture(page, baseURL, 'light')
  let release!: () => void
  const waitSession = new Promise<void>((resolve) => {
    release = resolve
  })
  let familyReads = 0
  await page.route('**/api/v1/session', async (route) => {
    await waitSession
    return route.fulfill({
      json: { id: 'core-account-example', username: 'fixture', role: 'user' },
    })
  })
  await page.route('**/api/v1/family/members**', (route) => {
    familyReads++
    return route.fulfill({ status: 403, json: { error: { message: 'Fixture unavailable' } } })
  })
  await page.goto('/settings?section=users&view=family')
  await expect(page.getByText('Connecting to useCloudOS...')).toBeVisible()
  expect(familyReads).toBe(0)
  release()
  await expect(page.getByText('Family settings unavailable')).toBeVisible()
  await page.getByRole('link', { name: 'Back to Account & trust' }).click()
  await expect(page.getByRole('link', { name: 'Manage family' })).toHaveCount(0)
  expect(familyReads).toBe(0)
  expect(unexpected).toEqual([])
})

test('membership refresh only restores focus from disappearing confirmation controls', async ({
  page,
  baseURL,
}) => {
  const unexpected = await fixture(page, baseURL, 'dark')
  const methods: string[] = []
  await page.route('**/api/v1/family/members**', (route) => {
    methods.push(route.request().method())
    return route.fulfill({
      json: { accounts: [{ id: 'core-account-sam', name: 'Sam Example', member: true }] },
    })
  })
  await page.goto('/settings?section=users&view=family')
  const region = page.getByRole('region', { name: 'Family settings' })
  const exclude = region.getByRole('button', { name: 'Exclude Sam Example' })
  const back = page.getByRole('link', { name: 'Back to Account & trust' })
  for (const outside of [false, true]) {
    await exclude.click()
    await expect(region.getByRole('button', { name: 'Cancel' })).toBeFocused()
    if (outside) {
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Shift+Tab')
      await expect(back).toBeFocused()
    } else {
      await page.keyboard.press('Tab')
      await expect(region.getByRole('button', { name: 'Confirm exclusion' })).toBeFocused()
    }
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(region.getByRole('button', { name: 'Cancel' })).toHaveCount(0)
    await expect(exclude).toBeVisible()
    await expect(
      outside ? back : region.getByRole('heading', { name: 'Family', exact: true }),
    ).toBeFocused()
  }
  expect(methods).toEqual(['GET', 'GET', 'GET'])
  expect(unexpected).toEqual([])
})
