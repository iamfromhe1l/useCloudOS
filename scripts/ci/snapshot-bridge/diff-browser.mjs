import { recovery } from './diff-recovery.mjs'
import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'
import { chromium, expect } from '@playwright/test'

const input = createInterface({ input: process.stdin })
const lines = input[Symbol.asyncIterator]()
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
})
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('download', () => errors.push('download'))
  page.on('pageerror', (e) => errors.push(e.message))
  const origin = 'https://localhost'
  const held = Promise.withResolvers()
  const arrived = Promise.withResolvers()
  const released = Promise.withResolvers()
  let calls = 0
  let permitted = 0
  let queue = Promise.resolve()
  const copy = recovery(page)
  function send(message) {
    const reply = queue.then(async () => {
      console.log(JSON.stringify(message))
      return JSON.parse((await lines.next()).value)
    })
    queue = reply.then(() => {})
    return reply
  }
  await page.route('**/*', async (route) => {
    const req = route.request()
    const u = new URL(req.url())
    const path = u.pathname
    assert.equal(u.origin, origin)
    if (path === '/api/apps/files/restore-copy' || u.searchParams.has('copy'))
      return copy.dispatch(route, send)
    assert.equal(req.method(), 'GET')
    assert.equal(req.postDataBuffer(), null)
    if (path === '/backup')
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><html lang="en" data-theme="dark"><link rel="icon" href="data:,"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/tokens.css"><body style="height:100vh;margin:0"><usecloud-backup-v0-16-0></usecloud-backup-v0-16-0><script type="module">import '/backup/index.js';document.querySelector('usecloud-backup-v0-16-0').host={version:1,styles:['/backup/style.css'],permissions:['storage.shared.read','background.run']}</script>`,
      })
    if (['/theme.css', '/tokens.css'].includes(path))
      return route.fulfill({ path: 'packages/theme/styles' + path })
    if (/^\/backup\/[\w-]+\.(js|css)$/.test(path))
      return route.fulfill({ path: 'apps/backup/frontend/dist/' + path.slice(8) })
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
  })
  await page.goto(origin + '/backup')
  await page
    .getByRole('combobox', { name: 'Backup plan', exact: true })
    .selectOption(process.env.BRIDGE_PLAN)
  await page
    .getByRole('navigation', { name: 'Backup sections' })
    .getByRole('button', { name: 'Restore', exact: true })
    .press('Enter')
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
  assert.deepEqual(errors, [])
  console.log(JSON.stringify('DIFF_UI_VERIFIED'))
} finally {
  await browser.close()
  input.close()
  process.stdin.pause()
}
