import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
const phase = process.env.USECLOUD_BACKUP_MANAGEMENT_CASE
const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS

test.use({ launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test('renames and pauses an existing plan after Store install', async ({
  page,
  request,
}, testInfo) => {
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
  await page.getByLabel('Plan name (optional)').fill('Original plan')
  await page.getByLabel('File path within shared storage').fill('management.txt')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Plan name', { exact: true }).fill('Renamed plan')
  await page.getByRole('button', { name: 'Save plan name' }).click()
  await expect(page.getByRole('option', { name: 'Renamed plan' })).toHaveCount(1)
  await page.getByLabel('Backup frequency').selectOption('6h')
  await page.getByRole('button', { name: 'Save schedule' }).click()
  await page.getByRole('button', { name: 'Pause schedule' }).click()
  await expect(page.getByText('Schedule paused.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Overview', exact: true }).click()
  await page.getByRole('button', { name: 'Back up now' }).click()
  await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
    timeout: 45_000,
  })
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await page.getByLabel('Backup date').selectOption({ index: 1 })
  const download = page.waitForEvent('download', { timeout: 30_000 })
  await page.getByRole('link', { name: 'Download restored file' }).click()
  expect(await readFile(await (await download).path(), 'utf8')).toBe('Plan management fixture')
  await page.getByRole('button', { name: 'Restore readiness' }).click()
  const board = page.getByRole('region', { name: 'Restore readiness' })
  await expect(
    board.getByRole('region', { name: 'Renamed plan' }).getByText('Paused', { exact: true }),
  ).toBeVisible()
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await board.screenshot({
      path: join(screenshots, 'management-overview-dark.png'),
      animations: 'disabled',
    })
  }
})

test('resumes a saved pause without replaying missed intervals', async ({ page }, testInfo) => {
  test.skip(
    phase !== 'restart' || testInfo.project.name !== 'desktop',
    'Requires a restarted service and a guest clock advanced past the paused interval',
  )
  await page.addInitScript(() => localStorage.setItem('usecloudos-theme-mode', 'light'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/apps/backup')
  await expect(page.getByRole('option', { name: 'Renamed plan' })).toHaveCount(1)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByLabel('Backup frequency')).toHaveValue('6h')
  await expect(page.getByText('Schedule paused.', { exact: false })).toBeVisible()
  const card = page.getByRole('heading', { name: 'Plan settings' }).locator('..')
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await card.screenshot({
      path: join(screenshots, 'management-settings-light.png'),
      animations: 'disabled',
    })
  }
  await page.getByRole('button', { name: 'Resume schedule' }).click()
  await expect(page.getByText('Next scheduled backup:', { exact: false })).toBeVisible()
  await expect(page.getByLabel('Backup frequency')).toHaveValue('6h')
  await page.getByRole('button', { name: 'Activity', exact: true }).click()
  const activity = page.getByRole('listitem')
  await expect(activity).toHaveCount(1)
  await expect(activity.first()).toContainText('succeeded')
  await expect(activity.first()).not.toContainText('Scheduled backup')
})
