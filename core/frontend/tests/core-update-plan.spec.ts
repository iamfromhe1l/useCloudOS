import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'

import { expectCopyFeedback } from './diagnostic-feedback'
import { assertShellGeometry, preparePage } from './helpers'

const build = {
  version: 'v0.4.0-fixture',
  commit: '299a433e11d5',
  build_time: '2026-12-04T06:35:00Z',
}
const steps = [
  [
    'verify-target',
    'Confirm a trusted Core artifact and exact target build through a supported release policy.',
  ],
  [
    'check-compatibility',
    'Confirm deployment, architecture, database schema and application compatibility.',
  ],
  ['prepare-recovery', 'Confirm a verified recovery path and appropriate backup.'],
  ['install-core', 'An operator separately installs the approved Core artifact.'],
  ['restart-core', 'An operator explicitly restarts Core after successful installation.'],
  ['verify-running-build', 'Confirm health and data persistence after restart.'],
]
const plan = {
  running: build,
  target: null,
  status: 'unavailable',
  applicability: 'unknown',
  compatibility: 'unknown',
  restart: { required_after_install: true, pending: 'unknown' },
  blocker: { code: 'TRUSTED_CORE_CHANNEL_UNAVAILABLE', message: 'Synthetic unavailable' },
  steps: steps.map(([id, description]) => ({ id, description, status: 'blocked' })),
}

async function tabTo(page: Page, target: Locator) {
  for (let count = 0; count < 50; count++) {
    if (await target.evaluate((el) => document.activeElement === el)) break
    await page.keyboard.press('Tab')
  }
  await expect(target).toBeFocused()
}

for (const theme of ['light', 'dark'] as const) {
  test('administrator reads Core update plan in ' + theme, async ({ page }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    await preparePage(page, theme)
    await page.route('**/api/v1/version', (route) => route.fulfill({ json: build }))
    let outcome: 'error' | 'valid' | 'unexpected' = 'error'
    let reads = 0
    await page.route('**/api/v1/system/core-update-plan', (route) => {
      expect(route.request().method()).toBe('GET')
      reads++
      return outcome === 'error'
        ? route.fulfill({ status: 503, json: { error: { message: 'fixture technical detail' } } })
        : route.fulfill({
            json:
              outcome === 'unexpected'
                ? { ...plan, target: { version: 'unverified-target' } }
                : plan,
          })
    })
    const capture = async (name: string, anchor: Locator) => {
      await anchor.scrollIntoViewIfNeeded()
      if (process.env.USECLOUD_CORE_PLAN_EVIDENCE)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_CORE_PLAN_EVIDENCE,
            name + '-' + info.project.name + '-' + theme + '.png',
          ),
          animations: 'disabled',
        })
    }
    await page.goto('/settings?section=about')
    const region = page.getByRole('region', { name: 'Core update status' })
    await expect(page.getByText('v0.4.0-fixture', { exact: true })).toBeVisible()
    await expect(region.getByText('Update status has not been checked.')).toBeVisible()
    expect(reads).toBe(0)
    const action = region.getByRole('button', { name: 'Check Core update status' })
    await tabTo(page, action)
    await page.keyboard.press('Enter')
    const retry = region.getByRole('button', { name: 'Retry Core update check' })
    await expect(retry).toBeFocused()
    await expect(region.getByText(/Could not confirm Core update status/)).toBeVisible()
    await expect(region.getByText('fixture technical detail')).toHaveCount(0)
    await capture('error', region)
    outcome = 'valid'
    await page.keyboard.press('Enter')
    await expect(region.getByText('Channel not configured')).toBeVisible()
    await expect(action).toBeFocused()
    await expect(region.getByText('v0.4.0-fixture')).toBeVisible()
    await expect(region.getByText('Technical update plan')).toHaveCount(0)
    expect(reads).toBe(2)
    await capture('unavailable', region)
    outcome = 'unexpected'
    await page.keyboard.press('Enter')
    await expect(region.getByText(/Could not confirm Core update status/)).toBeVisible()
    await expect(region.getByText('Channel not configured')).toHaveCount(0)
    await expect(region.getByText('unverified-target')).toHaveCount(0)
    // Existing Device info visibility switch, no role or permission changes.
    await page.getByRole('tab', { name: 'Device info' }).click()
    const developer = page.getByRole('switch', { name: 'Developer mode' })
    await expect(developer).not.toBeChecked()
    await developer.focus()
    await page.keyboard.press('Space')
    await expect(developer).toBeChecked()
    await page.getByRole('tab', { name: 'About' }).click()
    await expect(region.getByText('Update status has not been checked.')).toBeVisible()
    expect(reads).toBe(3)
    outcome = 'valid'
    await action.focus()
    await page.keyboard.press('Enter')
    await expect(region.getByText('Technical update plan')).toBeVisible()
    await expect(region.getByText('Unknown', { exact: true })).toHaveCount(3)
    await expect(action).toBeFocused()
    await expect(region.getByText(/All steps are blocked/)).toBeVisible()
    await expect(region.getByText(steps[5]![1]!)).toBeHidden()
    await page.keyboard.press('Shift+Tab')
    await expect(region.getByText('Review blocked steps')).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await expect(region.getByText(steps[5]![1]!)).toBeVisible()
    await expect(region.getByRole('button')).toHaveCount(1)
    await expect(action).toBeFocused()
    await assertShellGeometry(page)
    const { violations } = await new AxeBuilder({ page })
      .include('[data-app-window]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
    await capture('technical', region.getByRole('heading', { name: 'Technical update plan' }))
  })

  test(
    'ordinary user does not request the Core update plan in ' + theme,
    async ({ page }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      await preparePage(page, theme)
      await page.route('**/api/v1/session', (route) =>
        route.fulfill({ json: { id: 'fixture-member', username: 'household', role: 'user' } }),
      )
      await page.route('**/api/v1/version', (route) => route.fulfill({ json: build }))
      let reads = 0
      await page.route('**/api/v1/system/core-update-plan', (route) => {
        reads++
        return route.fulfill({ status: 403, json: { error: { message: 'not allowed' } } })
      })
      await page.goto('/settings?section=system')
      const developer = page.getByRole('switch', { name: 'Developer mode' })
      await developer.click()
      await page.getByRole('tab', { name: 'About' }).click()
      const region = page.getByRole('region', { name: 'Core update status' })
      await expect(
        region.getByText('Only a signed-in administrator can check the Core update plan.'),
      ).toBeVisible()
      await expect(region.getByRole('button')).toHaveCount(0)
      await expect(page.getByText('v0.4.0-fixture', { exact: true })).toBeVisible()
      expect(reads).toBe(0)
    },
  )
}

test('administrator previews and copies only confirmed Core diagnostics', async ({
  page,
}, info) => {
  await preparePage(page, 'dark')
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          if (document.body.dataset.summary) throw new Error('denied')
          document.body.dataset.summary = text
        },
      },
    })
  })
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  let stale = false
  let reads = 0
  await page.route('**/api/v1/version', (route) =>
    stale
      ? route.fulfill({ status: 503, json: { message: 'private' } })
      : route.fulfill({ json: { version: 'v0.4.0-rc.1', commit: build.commit } }),
  )
  await page.route('**/api/v1/system/core-update-plan', async (route) => {
    reads++
    await delayed
    return stale
      ? route.fulfill({ status: 503, json: { message: 'private' } })
      : route.fulfill({ json: { ...plan, running: { ...build, version: 'v0.4.0' } } })
  })
  await page.goto('/settings?section=about')
  const disclosure = page.getByText('Core diagnostic summary', { exact: true })
  await expect(page.getByText('Update status has not been checked.')).toBeVisible()
  await expect(disclosure).toHaveCount(0)
  await page.getByRole('tab', { name: 'Device info' }).click()
  await page.getByRole('switch', { name: 'Developer mode' }).press('Space')
  await page.getByRole('tab', { name: 'About' }).click()
  const check = page.getByRole('button', { name: 'Check Core update status' })
  await check.press('Tab')
  await expect(disclosure).toBeFocused()
  await page.keyboard.press('Enter')
  const preview = page.getByRole('region', { name: 'Core update status' }).locator('pre')
  await expect(preview).toContainText('Update plan: not checked')
  expect(reads).toBe(0)
  await check.press('Enter')
  const text =
    'Core build at last successful read\nVersion: v0.4.0-rc.1\nCommit: 299a433e11d5\nBuild time (UTC): Not recorded\nUpdate channel: not configured\nVersion at check: v0.4.0\nApplicability, compatibility and pending restart: unknown'
  await expect(preview).toContainText('Update plan: checking')
  const copy = page.getByRole('button', { name: 'Copy diagnostic summary' })
  await disclosure.press('Tab')
  await expect(copy).toBeFocused()
  const original = await copy.elementHandle()
  release()
  await expect(preview).toHaveText(text)
  await expect(copy).toBeFocused()
  await expect(copy).toBeInViewport({ ratio: 0.95 })
  expect(await original.evaluate((button) => document.activeElement === button)).toBe(true)
  const capture = async (state: string) => {
    if (state !== 'focus-after-response') await copy.scrollIntoViewIfNeeded()
    await assertShellGeometry(page)
    if (process.env.DIAG_DIR)
      await page.screenshot({
        path: resolve(process.env.DIAG_DIR, info.project.name + '-' + state + '.png'),
        animations: 'disabled',
      })
  }
  await capture('focus-after-response')
  await page.keyboard.press('Enter')
  await expect(page.locator('body')).toHaveAttribute('data-summary', text)
  await expectCopyFeedback(copy, page.getByText('Summary copied.'))
  expect(reads).toBe(1)
  await capture('confirmed')
  const { violations } = await new AxeBuilder({ page }).include('[data-app-window]').analyze()
  expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([])
  stale = true
  await check.press('Enter')
  await page.clock.setFixedTime(new Date('2026-10-14T20:43:06Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(preview).toHaveText(
    'Core build: read failed (cached values omitted)\nUpdate plan: read failed (cached values omitted)',
  )
  await expect(page.getByText('Summary copied.')).toHaveCount(0)
  // Session revalidation can unmount the disclosure until identity is confirmed.
  if (!(await preview.isVisible())) await disclosure.press('Enter')
  await expect(preview).toBeVisible()
  await copy.press('Space')
  await expectCopyFeedback(copy, page.getByText(/Copy blocked/))
  await expect(page.locator('body')).toHaveAttribute('data-summary', text)
  expect(reads).toBe(2)
  await capture('stale-denied')
})
