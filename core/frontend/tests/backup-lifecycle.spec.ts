import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'

const artifact = process.env.USECLOUD_BACKUP_PACKAGE
test.use({
  trace: 'off',
  launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
})

test('Store installs Backup and default uninstall retains the repository', async ({
  page,
  request,
}, testInfo) => {
  test.skip(
    !artifact || testInfo.project.name !== 'desktop',
    'Requires a fresh, isolated Debian/systemd Core, a test source and a Backup package',
  )
  test.setTimeout(180_000)
  const password = process.env.USECLOUD_BACKUP_PASSWORD
  if (password) {
    const login = await request.post('/api/v1/login', {
      data: { username: 'owner', password },
    })
    expect(login.status()).toBe(200)
    await page.context().addCookies((await request.storageState()).cookies)
  }
  const fixture = 'backup-lifecycle-fixture.txt'
  const fixtureBytes = Buffer.from('Backup lifecycle fixture')

  async function backupStatus() {
    const response = await request.get('/api/v1/apps')
    expect(response.ok()).toBe(true)
    const { applications } = await response.json()
    return applications.find(
      (app: { manifest: { metadata: { id: string } }; status: string }) =>
        app.manifest.metadata.id === 'backup',
    )?.status as string | undefined
  }

  async function install() {
    await page.goto('/store')
    await page.getByRole('button', { name: 'Store options' }).click()
    await page.getByRole('menuitem', { name: 'Install from .usecloud file' }).click()
    await page.getByLabel('Select application package').setInputFiles(artifact!)
    const dialog = page.getByRole('dialog', { name: 'Install Backup' })
    await dialog.getByRole('button', { name: 'Confirm and grant requested permissions' }).click()
    await expect(dialog).toBeHidden({ timeout: 45_000 })
    await expect.poll(backupStatus).toBe('running')
    await page.goto('/apps/backup')
  }

  async function uninstall() {
    await page.goto('/settings?section=apps')
    const card = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Backup', exact: true }),
    })
    await card.getByRole('button', { name: 'Uninstall', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Remove Backup?' })
    await expect(dialog.getByRole('checkbox')).not.toBeChecked()
    await dialog.getByRole('button', { name: 'Confirm removal' }).click()
    await expect(dialog).toBeHidden()
    await expect.poll(backupStatus).toBeUndefined()
    expect((await request.get('/api/apps/backup/state')).status()).toBe(404)
    expect((await request.get('/api/v1/health')).status()).toBe(200)
  }

  expect(
    await backupStatus(),
    'Run on an isolated Core with no existing Backup installation',
  ).toBeUndefined()
  await install()
  await expect(page.getByRole('heading', { name: 'Set up Backup' })).toBeVisible()
  await page.getByLabel('File path within shared storage').fill(fixture)
  await page.getByRole('button', { name: 'Save backup plan' }).click()
  await page.getByRole('button', { name: 'Back up now' }).click()
  await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
    timeout: 45_000,
  })
  await uninstall()

  await install()
  await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await page.getByRole('combobox', { name: 'Backup date' }).selectOption({ index: 1 })
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download restored file' }).click()
  expect(await readFile(await (await download).path())).toEqual(fixtureBytes)
  await uninstall()
})
