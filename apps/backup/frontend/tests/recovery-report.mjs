import { readFile } from 'node:fs/promises'
import { errors, expect } from '@playwright/test'

export async function deniedPlan(page) {
  await expect(page.getByRole('alert')).toContainText('Access to Backup status was denied.')
  const retry = page.getByRole('button', { name: 'Retry', exact: true })
  await expect(retry).toBeFocused()
  await expect(page.getByRole('region', { name: 'Trial restore' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Recovery kit' })).toHaveCount(0)
  await expect(page.getByLabel('Backup date')).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: 'Backup plan' })).toHaveCount(0)
  await expect(
    page.getByText(
      /Family photos|Trial restore passed|SHA-256 matches|Result not confirmed|Missing fields/,
    ),
  ).toHaveCount(0)
  // Observe beyond the 1.5 s plan polling interval. Only an explicit Retry can restart reads.
  const read = await page
    .waitForRequest(
      (r) => r.method() === 'GET' && new URL(r.url()).pathname.startsWith('/api/apps/backup/'),
      { timeout: 2000 },
    )
    .catch((error) => {
      if (!(error instanceof errors.TimeoutError)) throw error
    })
  expect(read).toBeUndefined()
  await expect(retry).toBeFocused()
  return retry
}

export async function recoveryReport(
  page,
  sections,
  freezeMotion,
  runAxe,
  layout,
  theme,
  setUnavailable,
  setSecondTime,
) {
  const capture = async (name, target) => {
    await target.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    if (process.env.REPORT_SHOTS)
      await page.screenshot({
        path: process.env.REPORT_SHOTS + '/' + layout + '-' + theme + '-' + name + '.png',
        animations: 'disabled',
      })
  }
  const kit = page.getByRole('region', { name: 'Recovery kit' })
  const date = page.getByLabel('Backup date')
  const open = async () => {
    await page.goto('https://backup.test/')
    await freezeMotion(page)
    await sections.getByRole('button', { name: 'Restore', exact: true }).click()
    await date.selectOption('a'.repeat(64))
    await expect(kit.getByRole('link', { name: 'Download recovery instructions' })).toBeVisible()
  }
  let count = 0
  const onDownload = () => {
    count++
  }
  page.on('download', onDownload)
  await open()
  await capture('kit', kit)
  const summary = kit.getByText('Check app inventory', { exact: true })
  const button = (name) => kit.getByRole('button', { name, exact: true })
  const inventory = Buffer.from(
    JSON.stringify(
      { applications: [{ id: 'files', name: 'Files', version: '0.7.0' }, { id: 'photos' }] },
      null,
      2,
    ) + '\n',
  )
  const pick = async (name, buffer) => {
    const choosing = page.waitForEvent('filechooser')
    await button(name).press('Enter')
    await (
      await choosing
    ).setFiles({ name: 'synthetic.json', mimeType: 'application/json', buffer })
  }
  const choose = async () => {
    await summary.press('Enter')
    await page.keyboard.press('Tab')
    await expect(button('Choose inventory')).toBeFocused()
    await pick('Choose inventory', inventory)
    await expect(kit.getByText('Missing fields')).toBeVisible()
  }
  await choose()
  await expect(kit.getByText(/Missing names: 1/)).toBeVisible()
  await capture('review', summary)
  await runAxe(page)
  const downloading = page.waitForEvent('download')
  await button('Save metadata report').press('Enter')
  const download = await downloading
  expect(download.suggestedFilename()).toBe('usecloud-recovery-v1.json')
  const report = await readFile(await download.path())
  expect(report.toString()).not.toMatch(/photos|fixture-plan|aaaaaa|Files|0\.7\.0/)
  expect(JSON.parse(report)).toMatchObject({
    version: 1,
    entries: 2,
    savedAt: '2026-11-01T09:00:00.123Z',
    configuration: 'unverified',
    metadata: 'incomplete',
  })
  await open()
  await expect(button('Save metadata report')).toHaveCount(0)
  await choose()
  await pick('Check saved report', report)
  await expect(kit.getByText(/^Match ·/)).toBeVisible()
  await capture('match', summary)
  await date.selectOption('b'.repeat(64))
  await expect(button('Save metadata report')).toHaveCount(0)
  await choose()
  await pick('Check saved report', report)
  await expect(kit.getByText(/^No match/)).toBeVisible()
  await page.evaluate(() => {
    globalThis.document.documentElement.style.fontSize = '200%'
  })
  await capture('text-200', summary)
  await expect(button('Check saved report')).toBeFocused()
  expect(await kit.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await page.evaluate(() => {
    globalThis.document.documentElement.style.fontSize = ''
  })
  await pick('Choose inventory', Buffer.from('{}'))
  await expect(kit.getByText(/Cannot read inventory/)).toBeVisible()
  await expect(button('Save metadata report')).toHaveCount(0)
  await pick('Choose inventory', inventory)
  await expect(button('Save metadata report')).toBeVisible()
  setUnavailable(403)
  await expect(summary).toHaveCount(0)
  const retry = await deniedPlan(page)
  await capture('denied', retry)
  await expect(button('Save metadata report')).toHaveCount(0)
  setUnavailable(false)
  await retry.press('Enter')
  await expect(page.getByRole('combobox', { name: 'Backup plan' })).toBeFocused()
  await expect(date).toHaveCount(0)
  await sections.getByRole('button', { name: 'Restore', exact: true }).press('Enter')
  await date.selectOption('b'.repeat(64))
  await expect(date).toHaveValue('b'.repeat(64))
  await expect(summary).toBeVisible()
  await expect(kit.getByText(/Missing fields|^Match ·|^No match/)).toHaveCount(0)
  await expect(button('Save metadata report')).toHaveCount(0)

  await choose()
  await expect(button('Save metadata report')).toBeVisible()
  setSecondTime('2026-02-31T09:00:00Z')
  await expect(summary).toHaveCount(0)
  await expect(kit.getByText(/Inventory check unavailable/)).toBeVisible()
  await expect(button('Save metadata report')).toHaveCount(0)
  await expect(kit).toBeFocused()
  setSecondTime('2026-10-01T09:00:00Z')
  await expect(summary).toBeVisible()
  await summary.press('Enter')
  await expect(button('Save metadata report')).toHaveCount(0)

  page.off('download', onDownload)
  expect(count).toBe(1)
}
