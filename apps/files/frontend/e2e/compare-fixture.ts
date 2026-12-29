import { expect, type Page } from '@playwright/test'

import { ENTRIES, mockApi, openFiles } from './files-fixtures'

export async function details(page: Page, theme: string, left = 'Projects') {
  const calls = await mockApi(page)
  await page.route('**/api/apps/files/entries?*', (route) => {
    const folder = new URL(route.request().url()).searchParams.get('path')
    const entries = folder ? [] : [...ENTRIES, { ...ENTRIES[0], name: 'Archive', path: 'Archive' }]
    return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
  })
  await openFiles(page, theme)
  await page.getByRole('button', { name: 'Actions for ' + left, exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  const panel = page.locator('[data-entry-details]')
  await expect(panel.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.evaluate(() => document.fonts.ready)
  return { panel, calls }
}

export const endpoint = '**/api/apps/files/folder-compare*'
export const left = 'Projects',
  right = 'Archive'
export const base = { left, right, hidden: false, mode: 'metadata' }
export const summary = {
  onlyLeft: 0,
  onlyRight: 0,
  sizeChanged: 0,
  contentChanged: 0,
  typeChanged: 0,
  sameSize: 0,
  sameContent: 0,
  sameDirectory: 0,
}
export const empty = { ...base, complete: true, summary, differences: [] }
export const sample = {
  ...empty,
  mode: 'content',
  summary: {
    ...summary,
    onlyLeft: 1,
    onlyRight: 1,
    contentChanged: 1,
    sameDirectory: 1,
    sameContent: 3,
  },
  differences: [
    { path: 'Empty', status: 'onlyLeft', leftKind: 'directory', leftSize: 0 },
    { path: 'Notes/Trip to 京都.txt', status: 'contentChanged', leftSize: 42, rightSize: 42 },
    { path: 'Plans.md', status: 'onlyRight', rightKind: 'file', rightSize: 0 },
  ],
}
export async function selectPair(page: Page, other = right) {
  const area = page.getByRole('region', { name: 'Folder comparison' })
  const button = (name: string) => area.getByRole('button', { name, exact: true })
  await button('Compare folders').press('Enter')
  await expect(button('Use this folder')).toBeDisabled()
  await button(other).press('Enter')
  await expect(button('Use this folder')).toBeEnabled()
  await button('Use this folder').press('Enter')
  await expect(button('Compare')).toBeVisible()
  return { area, button, check: button('Compare'), mode: area.getByRole('checkbox') }
}
