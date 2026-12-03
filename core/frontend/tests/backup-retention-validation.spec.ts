import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS

test.use({ launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test('validates retention against Restic after Store install', async ({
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
  await page.getByLabel('Plan name (optional)').fill('Validation fixture')
  await page.getByLabel('File path within shared storage').fill('validation.txt')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  const overview = page.getByRole('button', { name: 'Overview', exact: true })
  const retention = page.getByRole('region', { name: 'Retention preview' })
  const validate = retention.getByRole('button', { name: 'Validate retention preview' })
  const backup = page.getByRole('button', { name: 'Back up now' })

  await backup.click()
  await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
    timeout: 45_000,
  })
  await settings.click()
  await expect(retention.getByText('Repository not verified for this preview.')).toBeVisible()
  await validate.click()
  await expect(retention.getByText('Present in repository', { exact: true })).toHaveCount(1)
  await expect(retention.getByRole('status')).toContainText('Restore readability was not checked.')

  const capture = async (filename: string) => {
    if (screenshots) {
      await mkdir(screenshots, { recursive: true })
      await retention.screenshot({ path: join(screenshots, filename), animations: 'disabled' })
    }
  }
  await capture('retention-validation-dark.png')

  await retention.getByLabel('Retention policy').selectOption('latest')
  await retention.getByRole('button', { name: 'Save retention policy' }).click()
  await expect(retention.getByRole('status')).toContainText('Validation is stale.')
  await expect(retention.getByText('Present in repository', { exact: true })).toHaveCount(0)

  await overview.click()
  await backup.click()
  await settings.click()
  await expect(retention.getByRole('listitem')).toHaveCount(2, { timeout: 45_000 })
  await page.addInitScript(() => localStorage.setItem('usecloudos-theme-mode', 'light'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await settings.click()
  await expect(retention.getByText('Repository not verified for this preview.')).toBeVisible()
  await validate.click()
  await expect(retention.getByText('Present in repository', { exact: true })).toHaveCount(2)
  await capture('retention-validation-light.png')
})
