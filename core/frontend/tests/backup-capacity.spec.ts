import { createHash } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
const phase = process.env.USECLOUD_BACKUP_SPACE_CASE

test.use({ trace: 'off', launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test.beforeEach(async ({ page, request }, testInfo) => {
  test.skip(
    !phase || testInfo.project.name !== 'desktop',
    'Requires a disposable Core with constrained app storage',
  )
  const password = process.env.USECLOUD_BACKUP_PASSWORD
  if (password) {
    const login = await request.post('/api/v1/login', { data: { username: 'owner', password } })
    expect(login.status()).toBe(200)
    await page.context().addCookies((await request.storageState()).cookies)
  }
})

test('reports an oversized backup before staging and allows a smaller one', async ({
  page,
  request,
}) => {
  test.skip(
    phase !== 'backup' || !artifact,
    'Requires the Backup package and a fresh small filesystem',
  )
  test.setTimeout(180_000)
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

  await page.getByLabel('Plan name (optional)').fill('Oversized file')
  await page.getByLabel('File path within shared storage').fill('oversize.bin')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  await page.getByRole('button', { name: 'Back up now' }).click()
  await expect(page.getByRole('alert')).toContainText(/not enough space in Backup app storage/i)

  const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await page.locator('usecloud-backup-v0-5-0').screenshot({
      path: join(screenshots, 'backup-insufficient-space.png'),
      animations: 'disabled',
    })
  }
  await page.getByRole('button', { name: 'Add plan' }).click()
  await page.getByLabel('Plan name (optional)').fill('Small folder')
  await page.getByLabel('Source type').selectOption('directory')
  await page.getByLabel('Folder path within shared storage').fill('folder')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  await page.getByRole('button', { name: 'Back up now' }).click()
  await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
    timeout: 45_000,
  })
})

test('reports insufficient restore space while keeping the restore point', async ({ page }) => {
  test.skip(
    phase !== 'restore',
    'Requires the preceding backup and a disposable staging-space filler',
  )
  await page.goto('/apps/backup')
  await page.getByLabel('Backup plan').selectOption({ label: 'Small folder' })
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await page.getByLabel('Backup date').selectOption({ index: 1 })
  const contents = page.getByRole('region', { name: 'Snapshot contents' })
  await expect(contents.getByRole('alert')).toContainText(/not enough space in Backup app storage/i)
  await expect(contents.getByRole('button', { name: 'Retry' })).toBeVisible()

  const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await page.locator('usecloud-backup-v0-5-0').screenshot({
      path: join(screenshots, 'restore-insufficient-space.png'),
      animations: 'disabled',
    })
  }
})

test('downloads the same file after staging space is freed', async ({ page }) => {
  const expected = process.env.USECLOUD_BACKUP_FIXTURE_SHA256
  test.skip(
    phase !== 'recovered' || !expected,
    'Requires the earlier snapshot and the fixture hash',
  )
  await page.goto('/apps/backup')
  await page.getByLabel('Backup plan').selectOption({ label: 'Small folder' })
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await page.getByLabel('Backup date').selectOption({ index: 1 })
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download sample.bin' }).click()
  const bytes = await readFile(await (await download).path())
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(expected)
})
