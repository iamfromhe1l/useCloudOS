import { readFile } from 'node:fs/promises'

import { expect, type Page, test } from '@playwright/test'

import { createFamilyHousehold, familySpaceFixture } from './family-space-fixture'
import { assertShellGeometry } from './helpers'

const region = (page: Page) => page.getByRole('region', { name: 'Family files' })
const area = (page: Page, name: string) =>
  page.getByRole('group', { name: 'File area' }).getByRole('button', { name, exact: true })

async function personalFolder(page: Page, name: string) {
  await area(page, 'My files').click()
  await region(page).getByRole('textbox', { name: 'Folder name' }).fill(name)
  await region(page).getByRole('button', { name: 'Create folder' }).click()
  await region(page).getByRole('button', { name, exact: true }).click()
}

async function upload(page: Page, filename: string, bytes: Buffer) {
  await region(page).getByLabel('Choose a new file').setInputFiles({
    name: filename,
    mimeType: 'text/plain',
    buffer: bytes,
  })
  await region(page).getByRole('button', { name: 'Upload new file' }).click()
  await expect(region(page).getByRole('button', { name: 'Download ' + filename })).toBeVisible()
}

async function readDocument(page: Page, filename: string, bytes: Buffer) {
  const pending = page.waitForEvent('download')
  await region(page)
    .getByRole('button', { name: 'Download ' + filename })
    .click()
  const download = await pending
  expect(await download.failure()).toBeNull()
  expect(download.suggestedFilename()).toBe(filename)
  expect(await readFile(await download.path())).toEqual(bytes)
}

async function openFiles(page: Page) {
  await page.goto('/apps/files')
  await expect(page.getByRole('list', { name: 'Files and folders' })).toBeVisible()
}

async function membership(page: Page, member: boolean) {
  await page.goto('/settings')
  await page.getByRole('tab', { name: 'Account & trust', exact: true }).click()
  await page.getByRole('link', { name: 'Manage family' }).click()
  await page.getByRole('button', { name: (member ? 'Exclude' : 'Enroll') + ' Sam Example' }).click()
  await page
    .getByRole('button', { name: member ? 'Confirm exclusion' : 'Confirm enrollment' })
    .click()
  await expect(
    page.getByRole('button', { name: (member ? 'Enroll' : 'Exclude') + ' Sam Example' }),
  ).toBeVisible()
}

test('synthetic household compact save, second session, single share and rejoin', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(info.project.name !== 'compact')
  test.setTimeout(90_000)
  const household = createFamilyHousehold(true)
  household.enrolled = true
  const contexts = await Promise.all([
    browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, acceptDownloads: true }),
    ...Array.from({ length: 3 }, () =>
      browser.newContext({
        baseURL,
        viewport: { width: 1440, height: 900 },
        acceptDownloads: true,
      }),
    ),
  ])
  try {
    const [phone, second, river, owner] = await Promise.all(contexts.map((c) => c.newPage()))
    const fixtures = await Promise.all([
      familySpaceFixture(phone, baseURL, 'light', household, 'sam'),
      familySpaceFixture(second, baseURL, 'dark', household, 'sam'),
      familySpaceFixture(river, baseURL, 'dark', household, 'river'),
      familySpaceFixture(owner, baseURL, 'dark', household, 'admin'),
    ])
    const bytes = Buffer.from('Synthetic household document — first session\n')
    const privateBytes = Buffer.from('Synthetic private document — never shared\n')
    await openFiles(phone)
    await personalFolder(phone, 'Travel archive')
    await upload(phone, 'Itinerary.txt', bytes)
    await region(phone).getByRole('button', { name: 'My files', exact: true }).click()
    await personalFolder(phone, 'Private archive')
    await upload(phone, 'Private note.txt', privateBytes)
    await assertShellGeometry(phone)
    await openFiles(second)
    await area(second, 'My files').click()
    await region(second).getByRole('button', { name: 'Travel archive' }).click()
    await readDocument(second, 'Itinerary.txt', bytes)
    await region(second).getByRole('button', { name: 'Manage sharing' }).click()
    const sharing = region(second).getByRole('region', { name: 'Folder sharing' })
    await sharing.getByRole('combobox').selectOption('picker-river')
    await sharing.getByRole('button', { name: 'Save choice' }).click()
    await expect(sharing.getByText('Can view')).toBeVisible()
    await openFiles(river)
    await area(river, 'Shared with me').click()
    await expect(region(river).getByRole('button', { name: 'Private archive' })).toHaveCount(0)
    await expect(
      region(river).getByRole('list', { name: 'Folders' }).getByRole('listitem'),
    ).toHaveCount(1)
    await region(river).getByRole('button', { name: 'Travel archive' }).click()
    await expect(region(river).getByText('View only')).toBeVisible()
    await expect(region(river).getByRole('button', { name: 'Upload new file' })).toHaveCount(0)
    await expect(region(river).getByRole('button', { name: 'Manage sharing' })).toHaveCount(0)
    await readDocument(river, 'Itinerary.txt', bytes)
    await assertShellGeometry(river)
    await membership(owner, true)
    for (const page of [phone, second]) {
      await openFiles(page)
      await expect(area(page, 'My files')).toHaveCount(0)
    }
    await openFiles(river)
    await area(river, 'Shared with me').click()
    await expect(region(river).getByText('No folders shared with you')).toBeVisible()
    await membership(owner, false)
    await openFiles(second)
    await area(second, 'My files').click()
    await region(second).getByRole('button', { name: 'Travel archive' }).click()
    await readDocument(second, 'Itinerary.txt', bytes)
    await region(second).getByRole('button', { name: 'Manage sharing' }).click()
    await expect(sharing.getByText('No members selected')).toBeVisible()
    await region(second).getByRole('button', { name: 'My files', exact: true }).click()
    await region(second).getByRole('button', { name: 'Private archive' }).click()
    await readDocument(second, 'Private note.txt', privateBytes)
    await area(second, 'Shared with me').click()
    await expect(region(second).getByText('No folders shared with you')).toBeVisible()
    await openFiles(river)
    await area(river, 'Shared with me').click()
    await expect(region(river).getByText('No folders shared with you')).toBeVisible()
    for (const fixture of fixtures) expect(fixture.unexpected).toEqual([])
  } finally {
    await Promise.all(contexts.map((c) => c.close()))
  }
})
