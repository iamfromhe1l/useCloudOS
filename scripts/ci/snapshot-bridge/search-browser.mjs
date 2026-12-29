import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { restoreBrowser } from './restore-browser.mjs'

const held = Promise.withResolvers()
const arrived = Promise.withResolvers()
const released = Promise.withResolvers()
const allowed = []
let searches = 0
async function dispatch(route, send, url) {
  const req = route.request()
  const search = url.searchParams.has('search')
  const index = search ? ++searches : 0
  if (search || url.searchParams.has('copy') || url.pathname.startsWith('/api/apps/files/')) {
    assert.equal(
      search ? 'search' : (url.searchParams.get('mode') ?? url.searchParams.get('copy')),
      allowed.shift(),
    )
  }
  const reply = await send({
    path: url.pathname + url.search,
    method: req.method(),
    body: req.postDataBuffer()?.toString('base64'),
    hash: req.headers()['x-usecloud-copy-sha256'],
    type: req.headers()['content-type'],
  })
  if (index === 3) {
    arrived.resolve()
    await held.promise
  }
  await route.fulfill({
    status: reply.status,
    headers: Object.fromEntries(Object.entries(reply.headers).map(([k, v]) => [k, v.join(', ')])),
    body: Buffer.from(reply.body ?? '', 'base64'),
  })
  if (index === 3) released.resolve()
}

await restoreBrowser(dispatch, async (page) => {
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.getByLabel('Backup date').selectOption('after')
  await button('Search snapshot').press('Enter')
  const panel = page.getByRole('region', { name: 'Snapshot search' })
  const list = panel.getByRole('list', { name: 'Search results' })
  const input = panel.getByLabel('Name or path')
  const search = async (term) => {
    await input.fill(term)
    await expect(list).toHaveCount(0)
    await expect(button('Search')).toBeEnabled()
    assert.deepEqual(allowed, [])
    allowed.push('search')
    await button('Search').press('Enter')
  }
  await search('отчёт')
  await expect(list.locator('bdi')).toHaveText(['Архив/Отчёт 2026.pdf', 'Семья/Отчёт 2026.pdf'])
  await expect(list.locator('li span').filter({ hasText: 'File ·' })).toHaveText([
    'File · 4 B',
    'File · 9 B',
  ])
  const trigger = button('Restore as copy Семья/Отчёт 2026.pdf')
  await trigger.press('Enter')
  const editor = page.getByRole('region', { name: 'Restore as a copy' })
  await expect(editor).toContainText('Album/Семья/Отчёт 2026.pdf')
  await editor.getByLabel('Existing Shared folder').fill('Recovered')
  await editor.getByLabel('New file name').fill('report.pdf')
  allowed.push('preview')
  await button('Review copy').press('Enter')
  await expect(button('Confirm and create copy')).toBeEnabled()
  await expect(editor).toContainText('Recovered/report.pdf')
  assert.deepEqual(allowed, [])
  allowed.push('entry', 'create')
  await button('Confirm and create copy').press('Enter')
  await expect(editor).toContainText('Copy created in Shared')
  await button('Close copy review').press('Enter')
  await expect(trigger).toBeFocused()
  await search('чужой')
  await expect(panel.getByRole('status')).toHaveText('No matches in this snapshot.')
  await search('отчёт')
  await arrived.promise
  await button('Cancel search').press('Enter')
  await expect(button('Cancel search')).toHaveCount(0)
  held.resolve()
  await released.promise
  await expect(list).toHaveCount(0)
  await expect(panel.getByText('No matches in this snapshot.')).toHaveCount(0)
  await search('e\u0301')
  await expect(list.locator('bdi')).toHaveText(['Архив/E\u0301.txt'])
  assert.equal(await list.locator('bdi').textContent(), 'Архив/E\u0301.txt')
  await search('é')
  await expect(panel.getByRole('status')).toHaveText('No matches in this snapshot.')
  for (const message of ['Snapshot changed or busy. Check the date again.', 'Access denied.']) {
    await search('отчёт')
    await expect(panel.getByRole('alert')).toHaveText(message)
    await expect(list).toHaveCount(0)
    await expect(panel.getByText('No matches in this snapshot.')).toHaveCount(0)
  }
  assert.deepEqual(allowed, [])
  assert.equal(searches, 7)
})
console.log(JSON.stringify('SEARCH_UI_VERIFIED'))
