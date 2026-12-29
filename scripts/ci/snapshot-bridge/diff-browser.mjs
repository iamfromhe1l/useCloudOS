import { recovery } from './diff-recovery.mjs'
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { restoreBrowser } from './restore-browser.mjs'
const held = Promise.withResolvers()
const arrived = Promise.withResolvers()
const released = Promise.withResolvers()
let calls = 0
let permitted = 0
let copy
await restoreBrowser(
  async (route, send, u) => {
    const req = route.request()
    const path = u.pathname
    if (path === '/api/apps/files/restore-copy' || u.searchParams.has('copy'))
      return copy.dispatch(route, send)
    assert.equal(req.method(), 'GET')
    assert.equal(req.postDataBuffer(), null)
    const diff = u.searchParams.has('diff')
    const index = diff ? ++calls : 0
    if (diff) assert.equal(index, permitted)
    const { status, contentType, body } = await send(path + u.search)
    if (index === 3) {
      arrived.resolve()
      await held.promise
    }
    await route.fulfill({ status, contentType, body: Buffer.from(body, 'base64') })
    if (index === 3) released.resolve()
  },
  async (page) => {
    copy = recovery(page)
    const region = page.getByRole('region', { name: 'Snapshot comparison' })
    const button = (name) => region.getByRole('button', { name, exact: true })
    const list = region.getByRole('list', { name: 'Snapshot changes' })
    const status = region.getByRole('status')
    async function run(name) {
      assert.equal(calls, permitted)
      await expect(button(name)).toBeEnabled()
      permitted++
      await button(name).press('Enter')
    }
    for (const reverse of [false, true]) {
      await page.getByLabel('Backup date').selectOption(reverse ? 'before' : 'after')
      await expect(list).toHaveCount(0)
      await button('Compare snapshots').press('Enter')
      const from = reverse ? 'after' : 'before'
      const to = reverse ? 'before' : 'after'
      await region.getByRole('combobox', { name: 'From snapshot', exact: true }).selectOption(from)
      for (const [label, id] of [
        ['From snapshot', from],
        ['To snapshot', to],
      ]) {
        const point = region.locator('strong').filter({ hasText: new RegExp('^' + label + ' · ') })
        await expect(point).toBeVisible()
        await expect(point.locator('..').locator('bdi')).toHaveText(id)
      }
      await run('Compare')
      await expect(status).toHaveText('7 changes')
      await expect(list.locator('bdi')).toHaveText([
        'Folder/雪.bin',
        'added',
        'grown',
        'lost',
        'new-dir',
        'old-dir',
        'switch',
      ])
      await expect(list.locator('strong')).toHaveText(
        reverse
          ? ['Changed', 'Removed', 'Changed', 'Added', 'Removed', 'Added', 'Type changed']
          : ['Changed', 'Added', 'Changed', 'Removed', 'Added', 'Removed', 'Type changed'],
      )
      await expect(list.locator('li > span')).toHaveText([
        '4 B → 4 B',
        '0 B',
        reverse ? '3 B → 1 B' : '1 B → 3 B',
        '0 B',
        'Folder',
        'Folder',
        reverse ? 'Folder → 3 B' : '3 B → Folder',
      ])
      await expect(region.locator('dd')).toHaveText(['2', '2', '2', '1', '3'])
      if (!reverse) await copy.exercise(list)
    }
    await run('Compare again')
    await expect(button('Cancel')).toBeVisible()
    await arrived.promise
    await expect(list).toHaveCount(0)
    await button('Cancel').press('Enter')
    held.resolve()
    await released.promise
    await expect(status).toHaveText('Comparison cancelled.')
    for (const message of ['Snapshots changed or busy. Check the dates again.', 'Access denied.']) {
      await run('Compare again')
      await expect(status).toHaveText(message)
      await expect(list).toHaveCount(0)
    }
    await button('Close comparison').press('Enter')
    await expect(status).toHaveCount(0)
    assert.equal(calls, 5)
  },
)
console.log(JSON.stringify('DIFF_UI_VERIFIED'))
