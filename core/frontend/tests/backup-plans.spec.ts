import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
const legacyArtifact = process.env.USECLOUD_BACKUP_LEGACY_PACKAGE

test.use({
  trace: 'off',
  launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
})

test('Store upgrade preserves an existing restore point and new plans stay isolated', async ({
  page,
  request,
}, testInfo) => {
  test.skip(
    !artifact || !legacyArtifact || testInfo.project.name !== 'desktop',
    'Requires disposable Debian/systemd Core, the three source fixtures and both Backup packages',
  )
  test.setTimeout(180_000)
  const password = process.env.USECLOUD_BACKUP_PASSWORD
  if (password) {
    const login = await request.post('/api/v1/login', { data: { username: 'owner', password } })
    expect(login.status()).toBe(200)
    await page.context().addCookies((await request.storageState()).cookies)
  }

  async function installedVersion() {
    const response = await request.get('/api/v1/apps')
    expect(response.ok()).toBe(true)
    const { applications } = await response.json()
    return applications.find(
      (app: { manifest: { metadata: { id: string } } }) => app.manifest.metadata.id === 'backup',
    )?.manifest.metadata.version as string | undefined
  }

  async function sideload(file: string, action: string, version: string) {
    await page.goto('/store')
    await page.getByRole('button', { name: 'Store options' }).click()
    await page.getByRole('menuitem', { name: 'Install from .usecloud file' }).click()
    await page.getByLabel('Select application package').setInputFiles(file)
    const dialog = page.getByRole('dialog', { name: action + ' Backup' })
    await dialog.getByRole('button', { name: 'Confirm and grant requested permissions' }).click()
    await expect(dialog).toBeHidden({ timeout: 45_000 })
    await expect.poll(installedVersion).toBe(version)
    await page.goto('/apps/backup')
  }

  async function backup() {
    await page.getByRole('button', { name: 'Back up now' }).click()
    await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
      timeout: 45_000,
    })
  }

  async function newPlan(name: string, source: string) {
    await page.getByRole('button', { name: 'Add plan' }).click()
    await page.getByLabel('Plan name (optional)').fill(name)
    await page.getByLabel('File path within shared storage').fill(source)
    await page.getByRole('button', { name: 'Save backup plan' }).click()
    await expect(page.getByLabel('Backup plan').locator('option:checked')).toHaveText(name)
    await backup()
  }

  async function restore(label: string, expected: string) {
    await page.getByLabel('Backup plan').selectOption({ label })
    await page.getByRole('button', { name: 'Restore', exact: true }).click()
    const dates = page.getByLabel('Backup date')
    await expect(dates.locator('option')).toHaveCount(2)
    await dates.selectOption({ index: 1 })
    const download = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Download restored file' }).click()
    expect(await readFile(await (await download).path(), 'utf8')).toBe(expected)
  }

  expect(await installedVersion(), 'The test Core must start without Backup').toBeUndefined()
  await sideload(legacyArtifact!, 'Install', '0.2.0')
  await page.getByLabel('File path within shared storage').fill('legacy.txt')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  await backup()

  await sideload(artifact!, 'Update', '0.3.0')
  await restore('legacy.txt', 'Legacy plan fixture')
  await newPlan('Second document', 'second.txt')
  await newPlan('Third document', 'third.txt')
  await restore('Second document', 'Second plan fixture')

  const screenshotDirectory = process.env.USECLOUD_BACKUP_SCREENSHOTS
  if (screenshotDirectory) {
    await mkdir(screenshotDirectory, { recursive: true })
    const app = page.locator('usecloud-backup-v0-3-0')
    await app.screenshot({
      path: join(screenshotDirectory, 'plan-restore.png'),
      animations: 'disabled',
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await app.screenshot({
      path: join(screenshotDirectory, 'plan-restore-compact.png'),
      animations: 'disabled',
    })
  }

  await restore('Third document', 'Third plan fixture')
  await restore('legacy.txt', 'Legacy plan fixture')
})
