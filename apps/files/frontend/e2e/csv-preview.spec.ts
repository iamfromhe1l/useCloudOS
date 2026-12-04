import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { mockApi, openFiles } from './files-fixtures'

const actions = (page: Page, name: string) =>
  page.getByRole('button', { name: 'Actions for ' + name, exact: true })

test('previews valid CSV as literal cells and leaves malformed CSV as text', async ({
  page,
  colorScheme,
}) => {
  const csv = 'Item,Quantity,Note\r\n"Tea, green",12,=1+2\r\nPaper,6,<b>Restock</b>\r\n'
  const invalid = 'Item,Quantity\nTea'
  const requests = await mockApi(page, { 'Stock.CSV': csv, 'Malformed.csv': invalid })
  await openFiles(page, colorScheme ?? undefined)
  const menuItem = page.getByRole('menuitem', { name: 'Preview text', exact: true })
  const preview = page.getByRole('dialog', { name: 'Text preview', exact: true })

  await actions(page, 'Stock.CSV').click()
  await menuItem.click()
  const table = preview.getByRole('table', { name: 'CSV table', exact: true })
  await expect(table.getByRole('row')).toHaveCount(3)
  await expect(table.getByRole('cell', { name: 'Tea, green', exact: true })).toBeVisible()
  await expect(table.getByRole('cell', { name: '=1+2', exact: true })).toBeVisible()
  await expect(table.getByRole('cell', { name: '<b>Restock</b>', exact: true })).toBeVisible()
  await expect(table.locator('b')).toHaveCount(0)
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-4-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  const toggle = preview.getByRole('button', { name: 'Show plain text', exact: true })
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(preview.locator('pre')).toHaveJSProperty('textContent', csv)
  await expect(preview.getByRole('button', { name: 'Show table', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(table).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(actions(page, 'Stock.CSV')).toBeFocused()

  await actions(page, 'Malformed.csv').click()
  await menuItem.click()
  await expect(preview.locator('pre')).toHaveJSProperty('textContent', invalid)
  await expect(table).toHaveCount(0)
  await expect(preview.getByRole('button', { name: 'Show table' })).toHaveCount(0)
  expect(requests.filter((r) => r.pathname.endsWith('/content')).map((r) => r.path)).toEqual([
    'Stock.CSV',
    'Malformed.csv',
  ])
  expect(requests.every((r) => r.method === 'GET')).toBe(true)
})
