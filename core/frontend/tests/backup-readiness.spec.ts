import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
const phase = process.env.USECLOUD_BACKUP_READINESS_CASE
const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS

test.use({ launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test('records a trial restore for just one version after Store install', async ({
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
  const add = async (name: string) => {
    await page.getByLabel('Plan name (optional)').fill(name)
    await page.getByLabel('File path within shared storage').fill('readiness.txt')
    await page.getByRole('button', { name: 'Save backup plan' }).click()
  }
  await add('Scheduled plan')
  await page.getByRole('button', { name: 'Back up now' }).click()
  await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
    timeout: 45_000,
  })
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  const date = page.getByLabel('Backup date')
  await date.selectOption({ index: 1 })
  await expect(page.getByText('This version has not been tested.')).toBeVisible()
  await page.getByRole('button', { name: 'Run trial restore' }).click()
  await expect(page.getByText('Latest trial for this version: Passed')).toBeVisible({
    timeout: 45_000,
  })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Backup frequency').selectOption('6h')
  await page.getByRole('button', { name: 'Save schedule' }).click()
  await expect(page.getByText('Next scheduled backup:')).toBeVisible()
  await page.getByRole('button', { name: 'Overview', exact: true }).click()
  await page.getByRole('button', { name: 'Back up now' }).click()
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(date.getByRole('option')).toHaveCount(3, { timeout: 45_000 })
  await page.getByRole('button', { name: 'Add plan' }).click()
  await add('Manual plan')
  await page.getByRole('button', { name: 'Restore readiness' }).click()
  const board = page.getByRole('region', { name: 'Restore readiness' })
  const scheduled = board.getByRole('region', { name: 'Scheduled plan' })
  await expect(scheduled.getByText('Different version from the latest backup.')).toBeVisible()
  await expect(scheduled.locator('time')).toHaveCount(3)
  await expect(
    board.getByRole('region', { name: 'Manual plan' }).getByText('Never tested'),
  ).toBeVisible()
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await board.screenshot({
      path: join(screenshots, 'readiness-dark.png'),
      animations: 'disabled',
    })
  }
})

test('shows the saved result only for the tested version after a service restart', async ({
  page,
}, testInfo) => {
  test.skip(
    phase !== 'restart' || testInfo.project.name !== 'desktop',
    'Requires a restarted Backup service',
  )
  await page.addInitScript(() => localStorage.setItem('usecloudos-theme-mode', 'light'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/apps/backup')
  await page.getByRole('button', { name: 'Restore readiness' }).click()
  await page.getByRole('button', { name: 'Open Scheduled plan' }).click()
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  const date = page.getByLabel('Backup date')
  await date.selectOption({ index: 1 })
  await expect(page.getByText('This version has not been tested.')).toBeVisible()
  await date.selectOption({ index: 2 })
  const result = page.getByText('Latest trial for this version: Passed')
  await expect(result).toBeVisible()
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await page.getByText('Trial restore passed. Read', { exact: false }).scrollIntoViewIfNeeded()
    await page.locator('usecloud-backup-v0-13-0').screenshot({
      path: join(screenshots, 'readiness-restore-light.png'),
      animations: 'disabled',
    })
  }
})
