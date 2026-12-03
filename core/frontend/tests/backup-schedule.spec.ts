import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
const phase = process.env.USECLOUD_BACKUP_SCHEDULE_CASE
const screenshotDirectory = process.env.USECLOUD_BACKUP_SCREENSHOTS

test.use({ trace: 'off', launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test.beforeEach(async ({ page, request }, testInfo) => {
  test.skip(
    !phase || testInfo.project.name !== 'desktop',
    'Requires an isolated Debian/systemd Core',
  )
  const password = process.env.USECLOUD_BACKUP_PASSWORD
  if (password) {
    const login = await request.post('/api/v1/login', { data: { username: 'owner', password } })
    expect(login.status()).toBe(200)
    await page.context().addCookies((await request.storageState()).cookies)
  }
})

test('saves an opt-in schedule in the plan settings through Store installation', async ({
  page,
  request,
}) => {
  test.skip(phase !== 'setup' || !artifact, 'Requires a fresh Core and the Backup package')
  test.setTimeout(120_000)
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

  await page.getByLabel('Plan name (optional)').fill('Scheduled plan')
  await page.getByLabel('File path within shared storage').fill('scheduled.txt')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const frequency = page.getByLabel('Backup frequency')
  await expect(frequency).toHaveValue('manual')
  await frequency.selectOption('6h')
  await page.getByRole('button', { name: 'Save schedule' }).click()
  await expect(page.getByText('Next scheduled backup:')).toBeVisible()
  if (screenshotDirectory) {
    await mkdir(screenshotDirectory, { recursive: true })
    await page.locator('usecloud-backup-v0-6-0').screenshot({
      path: join(screenshotDirectory, 'backup-schedule.png'),
      animations: 'disabled',
    })
  }

  await page.getByRole('button', { name: 'Add plan' }).click()
  await page.getByLabel('Plan name (optional)').fill('Manual plan')
  await page.getByLabel('File path within shared storage').fill('manual.txt')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  await page.getByRole('button', { name: 'Back up now' }).click()
  await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
    timeout: 45_000,
  })
})

test('downloads an automatically created snapshot exactly once', async ({ page }) => {
  test.skip(phase !== 'due', 'Requires a saved schedule due in the disposable VM')
  test.setTimeout(90_000)
  await page.goto('/apps/backup')
  await page.getByLabel('Backup plan').selectOption({ label: 'Scheduled plan' })
  await page.getByRole('button', { name: 'Activity', exact: true }).click()
  const completed = page.getByRole('listitem').filter({ hasText: 'Scheduled backup' })
  await expect(completed.getByText('succeeded', { exact: true })).toBeVisible({ timeout: 45_000 })
  await expect(completed).toHaveCount(1)
  if (screenshotDirectory) {
    await mkdir(screenshotDirectory, { recursive: true })
    await page.locator('usecloud-backup-v0-6-0').screenshot({
      path: join(screenshotDirectory, 'scheduled-activity.png'),
      animations: 'disabled',
    })
  }
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await page.getByLabel('Backup date').selectOption({ index: 1 })
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download restored file' }).click()
  expect(await readFile(await (await download).path(), 'utf8')).toBe('Scheduled backup fixture')
  await page.getByLabel('Backup plan').selectOption({ label: 'Manual plan' })
  await page.getByRole('button', { name: 'Activity', exact: true }).click()
  await expect(page.getByRole('listitem').getByText('succeeded', { exact: true })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Scheduled backup' })).toHaveCount(0)
})
