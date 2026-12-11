import { expect, type Page } from '@playwright/test'

import { closeApplication } from '../tests/compact-shell-fixture'

export const note = 'Household walkthrough synthetic note.'
export const notePath = 'Documents/Family/pilot-note.txt'

export function fixtureEntries(path: string, time: string) {
  const entry = (name: string, location: string, kind: 'directory' | 'file') => ({
    name,
    path: location,
    kind,
    size: kind === 'file' ? note.length : 0,
    modifiedAt: time,
  })
  const folders = new Map([
    ['', [entry('Documents', 'Documents', 'directory')]],
    ['Documents', [entry('Family', 'Documents/Family', 'directory')]],
    ['Documents/Family', [entry('pilot-note.txt', notePath, 'file')]],
  ])
  const entries = folders.get(path)
  return entries && { entries, total: entries.length, offset: 0, limit: 100 }
}

export async function observeFiles(page: Page, capture: (name: string) => Promise<void>) {
  await expect(page.getByText(/Read-only storage/)).toBeVisible()
  const list = page.getByRole('list', { name: 'Files and folders' })
  const location = page.getByRole('navigation', { name: 'Storage path' })
  await expect(location.getByRole('button', { name: 'Shared storage' })).toHaveAttribute(
    'aria-current',
    'location',
  )
  await expect(list.getByRole('button', { name: 'Documents', exact: true })).toBeVisible()
  await capture('03a-files-list')
  await list.getByRole('button', { name: 'Documents', exact: true }).click()
  await expect(location.getByRole('button', { name: 'Documents', exact: true })).toHaveAttribute(
    'aria-current',
    'location',
  )
  await expect(list.getByRole('button', { name: 'Family', exact: true })).toBeVisible()
  await capture('03b-files-folder')
  await list.getByRole('button', { name: 'Family', exact: true }).click()
  await expect(location.getByRole('button', { name: 'Family', exact: true })).toHaveAttribute(
    'aria-current',
    'location',
  )
  await expect(location.getByRole('button', { name: 'Documents', exact: true })).toBeVisible()
  await expect(list.getByRole('button', { name: 'pilot-note.txt', exact: true })).toBeVisible()
  await capture('03c-files-nested')
  await page.getByRole('button', { name: 'Actions for pilot-note.txt' }).click()
  await page.getByText('Preview text', { exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(note, { exact: true })).toBeVisible()
  await capture('03-files')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await location.getByRole('button', { name: 'Documents', exact: true }).click()
  await expect(location.getByRole('button', { name: 'Documents', exact: true })).toHaveAttribute(
    'aria-current',
    'location',
  )
  await expect(list.getByRole('button', { name: 'Family', exact: true })).toBeVisible()
  await capture('03d-files-return')
  await closeApplication(page, 'Files')
}
