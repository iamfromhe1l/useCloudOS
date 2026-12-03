import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS

test.use({ launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test('shows measured copy progress and a completed restore point after Store install', async ({
  page,
  request,
}, testInfo) => {
  test.skip(!artifact || testInfo.project.name !== 'desktop', 'Requires a disposable systemd Core')
  test.setTimeout(180_000)
  const apps = await request.get('/api/v1/apps')
  expect(apps.ok()).toBe(true)
  const { applications } = await apps.json()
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
  await page.getByLabel('Plan name (optional)').fill('Progress fixture')
  await page.getByLabel('File path within shared storage').fill('progress.bin')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  const captureCopy = async (filename: string) => {
    await page.getByRole('button', { name: 'Back up now' }).click()
    const bar = page.getByRole('progressbar', { name: 'Reading staged data for the backup engine' })
    await expect(bar).toBeVisible({ timeout: 45_000 })
    await expect(bar).not.toHaveAttribute('aria-valuenow', '0')
    await expect(page.getByText(/of 536,870,912 bytes read from staging/)).toBeVisible()
    if (screenshots) {
      await mkdir(screenshots, { recursive: true })
      await page.locator('usecloud-backup-v0-8-0').screenshot({
        path: join(screenshots, filename),
        animations: 'disabled',
      })
    }
    await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeHidden({
      timeout: 60_000,
    })
    await expect(bar).toBeHidden()
  }
  await captureCopy('progress-dark-desktop.png')
  await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
    timeout: 60_000,
  })

  await page.addInitScript(() => localStorage.setItem('usecloudos-theme-mode', 'light'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await captureCopy('progress-light-compact.png')
  await page.getByRole('button', { name: 'Activity', exact: true }).click()
  await expect(page.getByRole('listitem').getByText('succeeded', { exact: true })).toHaveCount(2)
})
