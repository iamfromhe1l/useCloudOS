import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS

test.use({ launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test('downloads snapshot recovery instructions after Store install', async ({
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
  await page.getByLabel('File path within shared storage').fill('recovery.txt')
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  const restore = page.getByRole('button', { name: 'Restore', exact: true })
  const kit = page.getByRole('region', { name: 'Recovery kit' })
  await restore.click()
  await expect(
    kit.getByText('Create a backup before exporting recovery instructions.'),
  ).toBeVisible()
  await expect(kit.getByRole('link')).toHaveCount(0)
  await page.getByRole('button', { name: 'Overview', exact: true }).click()
  await page.getByRole('button', { name: 'Back up now' }).click()
  await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
    timeout: 45_000,
  })
  await restore.click()
  await expect(kit.getByText('Choose a backup date to export its instructions.')).toBeVisible()
  const select = page.getByLabel('Backup date')
  const snapshot = await select.selectOption({ index: 1 })
  const link = kit.getByRole('link', { name: 'Download recovery instructions' })

  const capture = async (filename: string) => {
    if (screenshots) {
      await mkdir(screenshots, { recursive: true })
      await kit.screenshot({ path: join(screenshots, filename), animations: 'disabled' })
    }
  }
  await capture('recovery-kit-dark.png')
  const event = page.waitForEvent('download', { timeout: 30_000 })
  await link.click()
  const guide = await event
  expect(guide.suggestedFilename()).toBe(`usecloud-recovery-${snapshot[0].slice(0, 12)}.md`)
  const instructions = await readFile(await guide.path(), 'utf8')
  expect(instructions).toContain(`Snapshot: ${snapshot[0]}`)
  expect(instructions).toContain('check --read-data')
  expect(instructions).toContain('mktemp -d')
  expect(instructions).not.toContain('recovery.txt')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const passwordLink = page.getByRole('link', { name: 'Download recovery password' })
  const passwordEvent = page.waitForEvent('download', { timeout: 30_000 })
  await passwordLink.click()
  const passwordDownload = await passwordEvent
  expect(passwordDownload.suggestedFilename()).toMatch(/^backup-recovery-.*\.txt$/)
  const password = (await readFile(await passwordDownload.path(), 'utf8')).trim()
  expect(password.length).toBeGreaterThan(0)
  expect(instructions.includes(password)).toBe(false)

  await restore.click()
  const fileEvent = page.waitForEvent('download', { timeout: 30_000 })
  await page.getByRole('link', { name: 'Download restored file' }).click()
  const file = await fileEvent
  expect(await readFile(await file.path())).toEqual(Buffer.from('Recovery kit fixture'))

  await page.addInitScript(() => localStorage.setItem('usecloudos-theme-mode', 'light'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await restore.click()
  await select.selectOption({ index: 1 })
  await capture('recovery-kit-light.png')
})
