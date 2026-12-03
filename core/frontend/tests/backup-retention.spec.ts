import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
const screenshotDirectory = process.env.USECLOUD_BACKUP_SCREENSHOTS

test.use({ trace: 'off', launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test.beforeEach(async ({ page, request }, testInfo) => {
  test.skip(
    !artifact || testInfo.project.name !== 'desktop',
    'Requires an isolated Debian/systemd Core',
  )
  const password = process.env.USECLOUD_BACKUP_PASSWORD
  if (password) {
    const login = await request.post('/api/v1/login', { data: { username: 'owner', password } })
    expect(login.status()).toBe(200)
    await page.context().addCookies((await request.storageState()).cookies)
  }
})

test('saves a retention preview and restores an eligible point', async ({ page, request }) => {
  test.setTimeout(150_000)
  const response = await request.get('/api/v1/apps')
  expect(response.ok()).toBe(true)
  const { applications } = await response.json()
  expect(
    applications.some(
      (app: { manifest: { metadata: { id: string } } }) => app.manifest.metadata.id === 'backup',
    ),
  ).toBe(false)

  await page.goto('/store')
  await page.getByRole('button', { name: 'Store options' }).click()
  await page.getByRole('menuitem', { name: 'Install from .usecloud file' }).click()
  await page.getByLabel('Select application package').setInputFiles(artifact!)
  const dialog = page.getByRole('dialog', { name: 'Install Backup' })
  await dialog.getByRole('button', { name: 'Confirm and grant requested permissions' }).click()
  await expect(dialog).toBeHidden({ timeout: 45_000 })
  await page.goto('/apps/backup')

  await page.getByLabel('Plan name (optional)').fill('Retention plan')
  await page.getByLabel('File path within shared storage').fill('retention.txt')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  const overview = page.getByRole('button', { name: 'Overview', exact: true })
  const preview = page.getByRole('region', { name: 'Retention preview' })
  await settings.click()
  await expect(preview.getByText('No restore points yet.')).toBeVisible()
  await expect(page.getByLabel('Retention policy')).toHaveValue('all')
  await overview.click()
  const backup = page.getByRole('button', { name: 'Back up now' })
  const restore = page.getByRole('button', { name: 'Restore', exact: true })
  const dates = page.getByLabel('Backup date').getByRole('option')
  for (const count of [2, 3]) {
    await backup.click()
    await restore.click()
    await expect(dates).toHaveCount(count, { timeout: 45_000 })
    await overview.click()
  }

  await settings.click()
  await page.getByLabel('Retention policy').selectOption('latest')
  await preview.getByRole('button', { name: 'Save retention policy' }).click()
  await expect(preview.getByText('Saved policy: 1 kept, 1 eligible for removal')).toBeVisible()
  await expect(
    preview.getByRole('listitem').first().getByText('Keep', { exact: true }),
  ).toBeVisible()
  await expect(
    preview.getByRole('listitem').last().getByText('Eligible for removal', { exact: true }),
  ).toBeVisible()

  const screenshot = async (name: string) => {
    const label = await preview.getAttribute('aria-labelledby')
    const report = await new AxeBuilder({ page })
      .include([['usecloud-backup-v0-7-0', `section[aria-labelledby="${label}"]`]])
      .analyze()
    expect(
      report.violations.filter(
        (violation) => violation.impact === 'critical' || violation.impact === 'serious',
      ),
    ).toEqual([])
    if (screenshotDirectory) {
      await mkdir(screenshotDirectory, { recursive: true })
      await preview.screenshot({ path: join(screenshotDirectory, name), animations: 'disabled' })
    }
  }
  await screenshot('retention-dark-desktop.png')
  await page.addInitScript(() => localStorage.setItem('usecloudos-theme-mode', 'light'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await settings.click()
  await expect(page.getByLabel('Retention policy')).toHaveValue('latest')
  await expect(page.getByLabel('Restore points to keep')).toHaveValue('1')
  await expect(preview.getByText('Saved policy: 1 kept, 1 eligible for removal')).toBeVisible()
  await screenshot('retention-light-compact.png')

  await restore.click()
  await expect(dates).toHaveCount(3)
  await page.getByLabel('Backup date').selectOption({ index: 2 })
  const download = page.waitForEvent('download', { timeout: 20_000 })
  await page.getByRole('link', { name: 'Download restored file' }).click()
  expect(await readFile(await (await download).path(), 'utf8')).toBe('Retention preview fixture')
})
