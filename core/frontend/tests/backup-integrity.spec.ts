import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
const phase = process.env.USECLOUD_BACKUP_INTEGRITY_CASE
const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS

test.use({ launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test('checks one plan after Store install', async ({ page, request }, testInfo) => {
  test.skip(
    phase !== 'setup' || !artifact || testInfo.project.name !== 'desktop',
    'Requires a disposable systemd Core',
  )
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
  await page.getByLabel('Plan name (optional)').fill('Checked plan')
  await page.getByLabel('File path within shared storage').fill('integrity.txt')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  await page.getByRole('button', { name: 'Back up now' }).click()
  await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
    timeout: 45_000,
  })

  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  const repository = page.getByRole('region', { name: 'Backup repository' })
  await settings.click()
  await expect(repository.getByText('Never checked', { exact: true })).toBeVisible()
  await repository.getByRole('button', { name: 'Check repository integrity' }).click()
  await expect(repository.getByText('Passed', { exact: true })).toBeVisible({ timeout: 45_000 })
  await expect(repository.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/)
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await repository.screenshot({
      path: join(screenshots, 'integrity-dark.png'),
      animations: 'disabled',
    })
  }
  await page.getByRole('button', { name: 'Add plan' }).click()
  await page.getByLabel('Plan name (optional)').fill('Unchecked plan')
  await page.getByLabel('File path within shared storage').fill('integrity.txt')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  await settings.click()
  await expect(repository.getByText('Never checked', { exact: true })).toBeVisible()
  await expect(repository.locator('time')).toHaveCount(0)
})

test('shows the saved integrity result after a service restart', async ({ page }, testInfo) => {
  test.skip(
    phase !== 'restart' || testInfo.project.name !== 'desktop',
    'Requires a restarted Backup service',
  )
  await page.addInitScript(() => localStorage.setItem('usecloudos-theme-mode', 'light'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/apps/backup')
  const selector = page.getByLabel('Backup plan')
  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  const repository = page.getByRole('region', { name: 'Backup repository' })
  await selector.selectOption({ label: 'Checked plan' })
  await settings.click()
  await expect(repository.getByText('Passed', { exact: true })).toBeVisible()
  await expect(repository.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/)
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await repository.screenshot({
      path: join(screenshots, 'integrity-light.png'),
      animations: 'disabled',
    })
  }
  await selector.selectOption({ label: 'Unchecked plan' })
  await settings.click()
  await expect(repository.getByText('Never checked', { exact: true })).toBeVisible()
})
