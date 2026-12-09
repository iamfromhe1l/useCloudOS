import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test, type TestInfo } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

const FIRST_BUILD = {
  version: 'v0.3.0',
  commit: 'a1b2c3d4e5f',
  build_time: '2026-12-01T00:00:00Z',
}
const SECOND_BUILD = {
  version: 'v0.4.0',
  commit: 'f6e5d4c3b2a',
  build_time: '2026-12-09T00:00:00Z',
}

async function capture(page: Page, info: TestInfo, theme: string, state: string) {
  if (!process.env.USECLOUD_ABOUT_STALE_EVIDENCE) return
  await page.evaluate(() => document.fonts.ready)
  // Compact viewports push the section below the fold; evidence must show the
  // state's key controls: the warning row when stale or unavailable, the copy
  // action otherwise.
  if (state === 'stale' || state === 'unavailable' || state === 'pending') {
    await page.getByRole('heading', { name: 'Running Core build' }).scrollIntoViewIfNeeded()
  } else {
    await page.getByRole('button', { name: 'Copy build info' }).scrollIntoViewIfNeeded()
  }
  await page.screenshot({
    path: resolve(
      process.env.USECLOUD_ABOUT_STALE_EVIDENCE,
      `${state}-${info.project.name}-${theme}.png`,
    ),
    animations: 'disabled',
  })
}

for (const theme of ['light', 'dark'] as const) {
  test(`About keeps the last confirmed build when a re-read fails in ${theme}`, async ({
    page,
  }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)

    let succeed = true
    let currentBuild: unknown = FIRST_BUILD
    let delayFirstRetry = false
    let requests = 0
    await page.route('**/api/v1/version', async (route) => {
      requests++
      if (!succeed) {
        return route.fulfill({ status: 503, json: { error: { message: 'Fixture failure' } } })
      }
      if (delayFirstRetry) {
        delayFirstRetry = false
        // Hold the Retry read in flight so the pending state stays observable.
        await new Promise((resolve) => setTimeout(resolve, 1500))
      }
      return route.fulfill({ json: currentBuild })
    })

    await page.goto('/settings?section=about')

    await expect(page.getByText('v0.3.0')).toBeVisible()
    await expect(page.getByText('a1b2c3d4e5f')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Copy build info' })).toBeVisible()
    await expect(page.getByText('Last confirmed build')).toHaveCount(0)
    const requestsAfterSuccess = requests
    await capture(page, info, theme, 'success')

    // Fail the next read, advance past staleTime and refocus so the shell
    // re-reads the version endpoint on its own.
    succeed = false
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:06Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))

    await expect(page.getByText('Last confirmed build')).toBeVisible()
    await expect(
      page.getByText('The latest read failed, so this build is not confirmed as current.'),
    ).toBeVisible()
    await expect(page.getByText('v0.3.0')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Copy build info' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(page.getByText('Fixture failure')).toHaveCount(0)
    // The failed re-read is a single read of the version endpoint.
    expect(requests).toBe(requestsAfterSuccess + 1)
    await capture(page, info, theme, 'stale')

    const { violations } = await new AxeBuilder({ page })
      .include('[data-app-window]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
    ).toEqual([])

    succeed = true
    currentBuild = SECOND_BUILD
    delayFirstRetry = true
    const requestsBeforeRetry = requests
    // Activate Retry with the keyboard so the focus-recovery path is exercised
    // in a real browser, not only in jsdom unit tests.
    const retry = page.getByRole('button', { name: 'Retry' })
    await retry.focus()
    await page.keyboard.press('Enter')

    // While the Retry read is in flight the stale warning stays visible, the
    // pending state is announced, and Retry cannot start a second read.
    await expect(page.getByText('Retrying the build read…')).toBeVisible()
    await expect(retry).toHaveAttribute('aria-disabled', 'true')
    await capture(page, info, theme, 'pending')

    await expect(page.getByText('v0.4.0')).toBeVisible()
    await expect(page.getByText('f6e5d4c3b2a')).toBeVisible()
    await expect(page.getByText('Last confirmed build')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Copy build info' })).toBeVisible()
    // Focus lands on the restored copy action so keyboard users keep their place.
    await expect(page.getByRole('button', { name: 'Copy build info' })).toBeFocused()
    // Retry only reads the version endpoint once more.
    expect(requests).toBe(requestsBeforeRetry + 1)
    await assertShellGeometry(page)
    await capture(page, info, theme, 'retry')
  })
}

for (const theme of ['light', 'dark'] as const) {
  test(`About recovers from an unavailable build read with the keyboard in ${theme}`, async ({
    page,
  }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)

    let succeed = false
    let requests = 0
    await page.route('**/api/v1/version', (route) => {
      requests++
      if (!succeed) {
        return route.fulfill({ status: 503, json: { error: { message: 'Fixture failure' } } })
      }
      return route.fulfill({ json: SECOND_BUILD })
    })

    await page.goto('/settings?section=about')

    await expect(page.getByText('Could not read the running Core build.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(page.getByText('Fixture failure')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Copy build info' })).toHaveCount(0)
    await capture(page, info, theme, 'unavailable')

    const { violations } = await new AxeBuilder({ page })
      .include('[data-app-window]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
    ).toEqual([])

    succeed = true
    const requestsBeforeRetry = requests
    const retry = page.getByRole('button', { name: 'Retry' })
    await retry.focus()
    await page.keyboard.press('Enter')

    await expect(page.getByText('v0.4.0')).toBeVisible()
    await expect(page.getByText('f6e5d4c3b2a')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Copy build info' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Copy build info' })).toBeFocused()
    expect(requests).toBe(requestsBeforeRetry + 1)
    await assertShellGeometry(page)
    await capture(page, info, theme, 'focus')
  })
}
