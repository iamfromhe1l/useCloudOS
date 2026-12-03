import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE

test.use({ trace: 'off', launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test('browse folder restore points and download the selected file in two plans', async ({
  page,
  request,
}, testInfo) => {
  test.skip(
    !artifact || testInfo.project.name !== 'desktop',
    'Requires disposable Debian/systemd Core, the alpha and beta fixtures and a Backup package',
  )
  test.setTimeout(180_000)
  const password = process.env.USECLOUD_BACKUP_PASSWORD
  if (password) {
    const login = await request.post('/api/v1/login', { data: { username: 'owner', password } })
    expect(login.status()).toBe(200)
    await page.context().addCookies((await request.storageState()).cookies)
  }

  const response = await request.get('/api/v1/apps')
  expect(response.ok()).toBe(true)
  const { applications } = await response.json()
  expect(
    applications.some(
      (app: { manifest: { metadata: { id: string } } }) => app.manifest.metadata.id === 'backup',
    ),
    'Run on a disposable Core without an existing Backup installation',
  ).toBe(false)
  await page.goto('/store')
  await page.getByRole('button', { name: 'Store options' }).click()
  await page.getByRole('menuitem', { name: 'Install from .usecloud file' }).click()
  await page.getByLabel('Select application package').setInputFiles(artifact!)
  const dialog = page.getByRole('dialog', { name: 'Install Backup' })
  await dialog.getByRole('button', { name: 'Confirm and grant requested permissions' }).click()
  await expect(dialog).toBeHidden({ timeout: 45_000 })
  await page.goto('/apps/backup')

  async function newFolderPlan(name: string, source: string) {
    await page.getByLabel('Plan name (optional)').fill(name)
    await page.getByLabel('Source type').selectOption('directory')
    await page.getByLabel('Folder path within shared storage').fill(source)
    await page.getByRole('button', { name: 'Save backup plan' }).click()
    await page.getByRole('button', { name: 'Back up now' }).click()
    await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
      timeout: 45_000,
    })
  }

  async function openSnapshot() {
    await page.getByRole('button', { name: 'Restore', exact: true }).click()
    await page.getByLabel('Backup date').selectOption({ index: 1 })
    await expect(page.getByRole('link', { name: 'Download folder archive' })).toBeVisible()
  }

  async function downloadFile(expected: string) {
    const received = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Download sample.txt' }).click()
    const downloaded = await received
    expect(downloaded.suggestedFilename()).toBe('sample.txt')
    expect(await readFile(await downloaded.path(), 'utf8')).toBe(expected)
  }

  await newFolderPlan('Alpha folder', 'alpha')
  await page.getByRole('button', { name: 'Add plan' }).click()
  await newFolderPlan('Beta folder', 'beta')
  await openSnapshot()
  await page.getByRole('button', { name: 'empty', exact: true }).click()
  await expect(page.getByText('This folder is empty.')).toBeVisible()
  await page.getByRole('button', { name: 'Up one folder' }).click()
  await downloadFile('Beta snapshot fixture')

  await page.getByLabel('Backup plan').selectOption({ label: 'Alpha folder' })
  await openSnapshot()
  await page.getByRole('button', { name: 'nested', exact: true }).click()
  await downloadFile('Alpha snapshot fixture')
  const fullArchive = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download folder archive' }).click()
  expect((await fullArchive).suggestedFilename()).toBe('alpha.tar')

  const screenshotDirectory = process.env.USECLOUD_BACKUP_SCREENSHOTS
  if (screenshotDirectory) {
    await mkdir(screenshotDirectory, { recursive: true })
    const app = page.locator('usecloud-backup-v0-4-0')
    await app.screenshot({
      path: join(screenshotDirectory, 'snapshot-files.png'),
      animations: 'disabled',
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await app.screenshot({
      path: join(screenshotDirectory, 'snapshot-files-compact.png'),
      animations: 'disabled',
    })
  }
})
