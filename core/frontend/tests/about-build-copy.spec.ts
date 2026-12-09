import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test, type TestInfo } from '@playwright/test'

import { preparePage } from './helpers'

const FULL_BUILD = {
  version: 'v0.4.0-rc.1',
  commit: '299a433e11d5',
  build_time: '2026-12-04T06:35:00Z',
}
const UNKNOWN_BUILD = { version: 'dev', commit: 'unknown', build_time: 'unknown' }
const FULL_TEXT =
  'Version: v0.4.0-rc.1\nCommit: 299a433e11d5\nBuild time (UTC): 2026-12-04T06:35:00Z'
const UNKNOWN_TEXT = 'Version: dev\nCommit: Not recorded\nBuild time (UTC): Not recorded'

type ClipboardMode = 'success' | 'reject' | 'unavailable'

async function routeVersion(page: Page, payload: unknown) {
  await page.route('**/api/v1/version', (route) => route.fulfill({ json: payload }))
}

// Synthetic clipboard only: never reads or writes the real system clipboard.
async function mockClipboard(page: Page, mode: ClipboardMode) {
  await page.addInitScript(
    ({ mode }) => {
      if (mode === 'unavailable') {
        Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
        return
      }
      const writes: string[] = []
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: (text: string) => {
            writes.push(text)
            return mode === 'reject' ? Promise.reject(new Error('blocked')) : Promise.resolve()
          },
        },
        configurable: true,
      })
      Object.defineProperty(window, '__clipboardWrites', { value: writes, configurable: true })
    },
    { mode },
  )
}

async function clipboardWrites(page: Page) {
  return page.evaluate(
    () => (window as unknown as { __clipboardWrites?: string[] }).__clipboardWrites,
  )
}

const copyButton = (page: Page) => page.getByRole('button', { name: 'Copy build info' })

async function capture(page: Page, info: TestInfo, theme: string, state: string) {
  if (!process.env.USECLOUD_ABOUT_EVIDENCE) return
  await page.evaluate(() => document.fonts.ready)
  // Compact viewports push the action row below the fold; evidence must show it.
  await copyButton(page).scrollIntoViewIfNeeded()
  await page.screenshot({
    path: resolve(
      process.env.USECLOUD_ABOUT_EVIDENCE,
      `${state}-${info.project.name}-${theme}.png`,
    ),
    animations: 'disabled',
  })
}

for (const theme of ['light', 'dark'] as const) {
  test(`About copies full build info by keyboard in ${theme}`, async ({ page }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)
    await routeVersion(page, FULL_BUILD)
    await mockClipboard(page, 'success')
    await page.goto('/settings?section=about')
    await expect(page.getByText('v0.4.0-rc.1')).toBeVisible()
    await expect(page.getByText('299a433e11d5')).toBeVisible()
    await expect(page.getByText('2026-12-04T06:35:00Z')).toBeVisible()
    const copy = copyButton(page)
    await expect(copy).toBeEnabled()
    await copy.focus()
    await copy.press('Enter')
    await expect(page.getByText('Copied build info to the clipboard.')).toBeVisible()
    expect(await clipboardWrites(page)).toEqual([FULL_TEXT])
    await capture(page, info, theme, 'full')
    const { violations } = await new AxeBuilder({ page })
      .include('[data-app-window]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
    ).toEqual([])
  })

  test(`About marks unknown fields and copies them by keyboard in ${theme}`, async ({
    page,
  }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)
    await routeVersion(page, UNKNOWN_BUILD)
    await mockClipboard(page, 'success')
    await page.goto('/settings?section=about')
    await expect(page.getByText('dev', { exact: true })).toBeVisible()
    await expect(page.getByText('Not recorded', { exact: true })).toHaveCount(2)
    const copy = copyButton(page)
    await copy.focus()
    await copy.press(' ')
    await expect(page.getByText('Copied build info to the clipboard.')).toBeVisible()
    expect(await clipboardWrites(page)).toEqual([UNKNOWN_TEXT])
    await capture(page, info, theme, 'unknown')
  })

  test(`About reports a blocked clipboard in ${theme}`, async ({ page }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)
    await routeVersion(page, FULL_BUILD)
    await mockClipboard(page, 'reject')
    await page.goto('/settings?section=about')
    const copy = copyButton(page)
    await expect(copy).toBeEnabled()
    await copy.click()
    await expect(
      page.getByText('Copy failed. Your browser blocked clipboard access.'),
    ).toBeVisible()
    await capture(page, info, theme, 'blocked')
  })

  test(`About disables copy when the clipboard is unavailable in ${theme}`, async ({
    page,
  }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)
    await routeVersion(page, FULL_BUILD)
    await mockClipboard(page, 'unavailable')
    await page.goto('/settings?section=about')
    await expect(copyButton(page)).toBeDisabled()
    await expect(page.getByText('Clipboard unavailable')).toBeVisible()
    await capture(page, info, theme, 'unavailable')
  })
}
