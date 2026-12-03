import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS

test.use({ launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test('checks the entire folder archive after Store install', async ({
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
  await page.getByLabel('Source type').selectOption('directory')
  await page.getByLabel('Folder path within shared storage').fill('trial-folder')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  await page.getByRole('button', { name: 'Back up now' }).click()
  await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
    timeout: 45_000,
  })
  const restore = page.getByRole('button', { name: 'Restore', exact: true })
  const date = page.getByLabel('Backup date')
  await restore.click()
  await date.selectOption({ index: 1 })

  const runTrial = async (filename: string) => {
    await expect(page.getByRole('button', { name: 'nested', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Run trial restore' }).click()
    await expect(
      page.getByRole('status').filter({
        hasText:
          'Trial restore passed. Read 3,072 bytes and checked the archive structure: 1 file, 2 folders.',
      }),
    ).toBeVisible()
    if (screenshots) {
      await page.getByText('Trial restore passed.', { exact: false }).scrollIntoViewIfNeeded()
      await mkdir(screenshots, { recursive: true })
      await page.locator('usecloud-backup-v0-12-0').screenshot({
        path: join(screenshots, filename),
        animations: 'disabled',
      })
    }
  }
  await runTrial('folder-trial-dark.png')
  await page.getByRole('button', { name: 'nested', exact: true }).click()
  const download = page.waitForEvent('download', { timeout: 30_000 })
  await page.getByRole('link', { name: 'Download trial.txt' }).click()
  expect(await readFile(await (await download).path(), 'utf8')).toBe('Trial fixture')

  await page.addInitScript(() => localStorage.setItem('usecloudos-theme-mode', 'light'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await restore.click()
  await date.selectOption({ index: 1 })
  await runTrial('folder-trial-light.png')
})
