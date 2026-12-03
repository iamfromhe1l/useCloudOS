import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const oldPackage = process.env.USECLOUD_BACKUP_LEGACY_PACKAGE
const newPackage = process.env.USECLOUD_BACKUP_PACKAGE
const resumeOnly = process.env.USECLOUD_BACKUP_UPGRADE_CASE === 'resume'
const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS

test.use({ trace: 'off', launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } })

test('preserves existing Backup repositories through the 0.14 to 0.15 Store update', async ({
  page,
  request,
}, testInfo) => {
  test.skip(
    resumeOnly || !oldPackage || !newPackage || testInfo.project.name !== 'desktop',
    'Requires a fresh disposable Debian/systemd Core and both packages',
  )
  test.setTimeout(240_000)
  const installed = async () => {
    const response = await request.get('/api/v1/apps')
    expect(response.ok()).toBe(true)
    const { applications } = await response.json()
    return applications.find(
      (app: { manifest: { metadata: { id: string } } }) => app.manifest.metadata.id === 'backup',
    )?.manifest.metadata.version as string | undefined
  }
  const install = async (file: string, action: string, version: string) => {
    await page.goto('/store')
    await page.getByRole('button', { name: 'Store options' }).click()
    await page.getByRole('menuitem', { name: 'Install from .usecloud file' }).click()
    await page.getByLabel('Select application package').setInputFiles(file)
    const dialog = page.getByRole('dialog', { name: action + ' Backup' })
    await dialog.getByRole('button', { name: 'Confirm and grant requested permissions' }).click()
    await expect(dialog).toBeHidden({ timeout: 45_000 })
    await expect.poll(installed).toBe(version)
    await page.goto('/apps/backup')
  }
  const tab = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const plan = page.getByLabel('Backup plan')
  const point = page.getByLabel('Backup date')
  const pick = async (label: string) => {
    await plan.selectOption({ label })
    await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
  }
  const backup = async () => {
    await tab('Back up now')
    await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
      timeout: 45_000,
    })
  }
  const download = async (label: string) => {
    const pending = page.waitForEvent('download', { timeout: 30_000 })
    await page.getByRole('link', { name: label }).click()
    return readFile(await (await pending).path())
  }
  const readPlans = async () => {
    const response = await request.get('/api/apps/backup/state?plans=1')
    expect(response.ok()).toBe(true)
    const { plans } = await response.json()
    return plans as { id: string; name: string }[]
  }
  const readHistory = async (id: string) => {
    const response = await request.get('/api/apps/backup/state?plan=' + id)
    expect(response.ok()).toBe(true)
    const { source, sourceKind, destination, jobs, trials, schedule } = await response.json()
    return { source, sourceKind, destination, jobs, trials, schedule }
  }
  const capture = async () => {
    if (!screenshots) return
    await mkdir(screenshots, { recursive: true })
    await page.getByRole('region', { name: 'Restore readiness' }).screenshot({
      path: join(screenshots, 'store-upgrade-readiness.png'),
      animations: 'disabled',
    })
  }

  expect(await installed()).toBeUndefined()
  await install(oldPackage!, 'Install', '0.14.0')
  await page.getByLabel('Plan name (optional)').fill('Manual file')
  await page.getByLabel('File path within shared storage').fill('upgrade-file.txt')
  await tab('Save backup plan')
  await backup()
  await tab('Settings')
  const fileKey = await download('Download recovery password')
  expect(fileKey.length).toBeGreaterThan(0)
  await tab('Check repository integrity')
  await expect(
    page.getByRole('region', { name: 'Backup repository' }).getByText('Passed', { exact: true }),
  ).toBeVisible({ timeout: 45_000 })
  await tab('Restore')
  await point.selectOption({ index: 1 })
  await tab('Run trial restore')
  await expect(page.getByText('Latest trial for this version: Passed')).toBeVisible()

  await tab('Add plan')
  await page.getByLabel('Plan name (optional)').fill('Paused folder')
  await page.getByLabel('Source type').selectOption('directory')
  await page.getByLabel('Folder path within shared storage').fill('upgrade-folder')
  await tab('Save backup plan')
  await backup()
  await tab('Settings')
  const folderKey = await download('Download recovery password')
  expect(folderKey.length > 0 && !folderKey.equals(fileKey)).toBe(true)
  await page.getByLabel('Backup frequency').selectOption('6h')
  await tab('Save schedule')
  await tab('Pause schedule')
  await expect(page.getByText('Schedule paused.', { exact: false })).toBeVisible()
  await tab('Restore')
  await point.selectOption({ index: 1 })
  await expect(page.getByRole('button', { name: 'nested', exact: true })).toBeVisible({
    timeout: 40_000,
  })
  const oldArchive = await download('Download folder archive')
  const before = await readPlans()
  const histories = await Promise.all(before.map(({ id }) => readHistory(id)))

  await install(newPackage!, 'Update', '0.15.0')
  expect(await readPlans()).toEqual(before)
  expect(await Promise.all(before.map(({ id }) => readHistory(id)))).toEqual(histories)
  await pick('Manual file')
  await tab('Settings')
  expect((await download('Download recovery password')).equals(fileKey)).toBe(true)
  await expect(
    page.getByRole('region', { name: 'Backup repository' }).getByText('Passed', { exact: true }),
  ).toBeVisible()
  await tab('Restore')
  await point.selectOption({ index: 1 })
  await expect(page.getByText('Latest trial for this version: Passed')).toBeVisible()
  expect(await download('Download restored file')).toEqual(Buffer.from('Upgrade file fixture'))
  const guide = (await download('Download recovery instructions')).toString('utf8')
  expect(guide.includes(fileKey.toString('utf8').trim())).toBe(false)

  await pick('Paused folder')
  await tab('Settings')
  expect((await download('Download recovery password')).equals(folderKey)).toBe(true)
  await expect(page.getByLabel('Backup frequency')).toHaveValue('6h')
  await expect(page.getByText('Schedule paused.', { exact: false })).toBeVisible()
  await tab('Validate retention preview')
  await expect(page.getByText('Present in repository', { exact: true })).toBeVisible()
  await tab('Restore')
  await point.selectOption({ index: 1 })
  await expect(page.getByRole('button', { name: 'empty', exact: true })).toBeVisible({
    timeout: 40_000,
  })
  expect(await download('Download folder archive')).toEqual(oldArchive)
  await tab('nested')
  expect(await download('Download sample.txt')).toEqual(Buffer.from('Upgrade folder fixture'))
  await tab('Restore readiness')
  await expect(
    page.getByRole('region', { name: 'Paused folder' }).getByText('Paused', { exact: true }),
  ).toBeVisible()
  await capture()
})

test('resumes the upgraded folder plan without replay after a systemd restart', async ({
  page,
  request,
}, testInfo) => {
  test.skip(
    !resumeOnly || testInfo.project.name !== 'desktop',
    'Requires the completed update, a guest clock advance and a service restart',
  )
  await page.goto('/apps/backup')
  const plan = page.getByLabel('Backup plan')
  const id = (await plan.selectOption({ label: 'Paused folder' }))[0]
  const state = async () => {
    const response = await request.get('/api/apps/backup/state?plan=' + id)
    expect(response.ok()).toBe(true)
    return response.json()
  }
  const before = await state()
  expect(before.schedule.paused).toBe(true)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByLabel('Backup frequency')).toHaveValue('6h')
  await expect(page.getByText('Schedule paused.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Resume schedule' }).click()
  await expect(page.getByText('Next scheduled backup:', { exact: false })).toBeVisible()
  const after = await state()
  expect(after.schedule.cadence).toBe('6h')
  expect(after.schedule.paused).toBeUndefined()
  expect(Date.parse(after.schedule.next)).toBeGreaterThan(Date.parse(before.schedule.next))
  expect(after.jobs).toEqual(before.jobs)
})
