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
              applications:
                state === 'missing'
                  ? []
                  : [{ manifest, status: state, grants: manifest.permissions }],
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

test('archive retains its disclosure and focus across held registry checks', async ({
  page,
}, info) => {
  await page.clock.install()
  await preparePage(page, 'dark')
  let status = 'running'
  let permissions = ['storage.shared.read', 'storage.shared.write']
  let release: () => void = () => {}
  let hold: Promise<void> | undefined
  await page.route('**/api/v1/apps', async (route) => {
    await hold
    await route.fulfill({
      json: {
        systemApplications: [],
        applications: [{ manifest, status, effectivePermissions: permissions }],
      },
    })
  })
  const check = async () => {
    hold = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.clock.fastForward(31000)
    await expect(page.getByText('Checking Files status…')).toBeVisible()
  }
  await page.goto('/')
  const summary = page.getByText('Household archive', { exact: true })
  await summary.press('Enter')
  await page.keyboard.press('Tab')
  const action = page.getByRole('link', { name: 'Open Files to choose a folder' })
  await expect(action).toBeFocused()
  await check()
  const pending = page.getByRole('link', { name: 'Shared storage access unconfirmed' })
  await expect(pending).toBeFocused()
  await expect(pending).toBeDisabled()
  if (process.env.HAR_CAPTURE) {
    await pending.scrollIntoViewIfNeeded()
    await page.screenshot({
      path: process.env.HAR_CAPTURE + '/' + info.project.name + '-dark-checking.png',
      animations: 'disabled',
    })
  }
  await expect(pending).not.toHaveAttribute('href', /.+/)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/$/)
  release()
  await expect(action).toBeFocused()
  await check()
  permissions = []
  release()
  await expect(page.getByText(/cannot browse Shared storage/)).toBeVisible()
  await expect(summary).toBeFocused()
  await expect(action).toHaveCount(0)
  await check()
  const outside = page.getByText('Technical details', { exact: true })
  await outside.focus()
  await expect(outside).toBeFocused()
  status = 'stopped'
  release()
  await expect(page.getByText('Files is installed but unavailable.')).toBeVisible()
  await expect(summary).toHaveCount(0)
  await expect(outside).toBeFocused()
  status = 'running'
  permissions = ['storage.shared.read', 'storage.shared.write']
  await page.getByRole('button', { name: 'Retry Files status' }).press('Enter')
  await summary.press('Enter')
  await action.focus()
  await check()
  status = 'stopped'
  release()
  await expect(page.getByRole('heading', { name: 'Your cloud at home' })).toBeFocused()
})

test('Retry returns focus to the open archive unless focus left the retry control', async ({
  page,
}) => {
  await page.clock.install()
  await preparePage(page, 'dark')
  let failed = false
  let hold: Promise<void> | undefined
  await page.route('**/api/v1/apps', async (route) => {
    if (failed) return route.fulfill({ status: 503, body: 'Unavailable' })
    await hold
    return route.fulfill({
      json: {
        systemApplications: [],
        applications: [
          {
            manifest,
            status: 'running',
            effectivePermissions: ['storage.shared.read', 'storage.shared.write'],
          },
        ],
      },
    })
  })
  await page.goto('/')
  const summary = page.getByText('Household archive', { exact: true })
  const action = page.getByRole('link', { name: 'Open Files to choose a folder' })
  const outside = page.getByText('Technical details', { exact: true })
  await summary.press('Enter')
  await expect(action).toBeVisible()
  for (const leave of [false, true]) {
    failed = true
    await page.clock.fastForward(31000)
    await expect(page.getByText('Files status could not be confirmed.')).toBeVisible()
    await expect(action).toHaveCount(0)
    failed = false
    let release!: () => void
    hold = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.getByRole('button', { name: 'Retry Files status' }).press('Enter')
    await expect(page.getByRole('button', { name: /Retry Files status.*Retrying/ })).toBeVisible()
    if (leave) await outside.focus()
    release()
    await expect(action).toBeVisible()
    await expect(leave ? outside : summary).toBeFocused()
    if (!leave) {
      await page.keyboard.press('Tab')
      await expect(action).toBeFocused()
    }
  }
})
