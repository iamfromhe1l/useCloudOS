import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'
import { chromium, expect } from '@playwright/test'

import { subtreeBrowser } from './subtree-browser.mjs'
import { comparison } from './compare.mjs'
import { folderComparison } from './folder-compare-browser.mjs'
import { duplicateBrowser } from './duplicate-browser.mjs'
import { folderExport } from './folder-export.mjs'
import { seedUsageTree, checkUsage } from './usage-tree.mjs'

const responses = createInterface({ input: process.stdin })
const lines = responses[Symbol.asyncIterator]()
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
})
let page
try {
  page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(6000)
  let downloads = 0
  page.on('download', () => downloads++)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) console.error(r.status(), new URL(r.url()).pathname)
  })
  const origin = 'https://localhost'
  let release
  const held = new Promise((resolve) => {
    release = resolve
  })
  const compare = comparison(page)
  const folders = folderComparison(page)
  const duplicates = duplicateBrowser(page)
  let exports
  const subtree = subtreeBrowser(page)
  const measurements = []
  let target
  let queue = Promise.resolve()
  const calls = []
  const unexpected = []
  await page.route('**/*', async (route) => {
    const req = route.request()
    const u = new URL(req.url())
    const path = u.pathname
    if (u.origin === origin) {
      if (['/backup', '/files'].includes(path)) {
        const app = path.slice(1)
        const tag = app === 'backup' ? 'usecloud-backup-v0-16-0' : 'usecloud-files-v0-7-0'
        const permissions =
          app === 'backup'
            ? ['storage.shared.read', 'background.run']
            : u.search === '?export'
              ? ['storage.shared.read']
              : ['storage.shared.read', 'storage.shared.write']
        return route.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><html lang="en" data-theme="dark"><link rel="icon" href="data:,"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/tokens.css"><body style="height:100vh;margin:0"><${tag}></${tag}><script type="module">import '/${app}/index.js';document.querySelector('${tag}').host={version:1,styles:['/${app}/style.css'],permissions:${JSON.stringify(permissions)}}</script>`,
        })
      }
      if (['/theme.css', '/tokens.css'].includes(path))
        return route.fulfill({ path: 'packages/theme/styles' + path })
      const asset = path.match(/^\/(files|backup)\/([\w-]+\.(?:js|css))$/)
      if (asset) return route.fulfill({ path: 'apps/' + asset[1] + '/frontend/dist/' + asset[2] })
      if (path.startsWith('/api/apps/')) {
        subtree.before(req)
        const headers = req.headers()
        const mode = u.searchParams.get('mode')
        if (path === '/api/apps/files/restore-copy') {
          assert.equal(u.searchParams.get('source'), 'Album/nested/report.bin')
          assert.equal(u.searchParams.get('target'), target)
        }
        const entry = u.searchParams.get('copy') === 'entry'
        if (entry)
          for (const name of [
            'range',
            'if-range',
            'if-match',
            'if-none-match',
            'if-modified-since',
            'if-unmodified-since',
          ])
            assert.equal(headers[name], undefined)
        const reply = queue.then(async () => {
          console.log(
            JSON.stringify({
              method: req.method(),
              path: path + u.search,
              hash: headers['x-usecloud-copy-sha256'],
              body: req.postDataBuffer()?.toString('base64'),
            }),
          )
          return JSON.parse((await lines.next()).value)
        })
        queue = reply.then(() => {})
        const { status, headers: raw, body } = await reply
        if (path === '/api/apps/files/archive')
          return exports.respond(
            route,
            status,
            Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.join(', ')])),
            body,
          )
        if (path === '/api/apps/files/folder-usage') {
          assert.equal(req.method(), 'GET')
          const name = u.searchParams.get('path')
          const hidden = u.searchParams.get('hidden') === '1'
          assert.equal(u.search, '?path=' + name + '&hidden=' + Number(hidden))
          const result = JSON.parse(Buffer.from(body, 'base64').toString())
          if (name === 'Revoked') {
            assert.equal(status, 403)
            assert.equal('totals' in result, false)
          } else {
            assert.equal(status, 200)
            if (name === 'Documents') checkUsage(result, hidden)
            else
              assert.deepEqual(result, {
                path: name,
                hidden,
                complete: false,
                reason: name === 'Deep' ? 'limit' : 'unsupported',
              })
          }
          measurements.push(u.search)
          if (measurements.length === 2) await held
        }
        if ((mode && path !== '/api/apps/files/folder-compare') || entry)
          calls.push([mode || 'read', status])
        if (
          mode === 'create' &&
          u.searchParams.get('target') === 'Recovered/lost.bin' &&
          status === 201
        )
          return route.abort('failed')
        const response = {
          status,
          headers: Object.fromEntries(
            Object.entries(raw).map(([key, val]) => [key, val.join(', ')]),
          ),
          body: Buffer.from(body || '', 'base64'),
        }
        if (path === '/api/apps/files/folder-compare') return folders.respond(route, response)
        if (path === '/api/apps/files/duplicate-insights')
          return duplicates.respond(route, response)
        if (u.searchParams.has('subtree')) return subtree.respond(route, response)
        if (u.searchParams.has('verify')) return compare.content(route, response)
        if (u.searchParams.has('compare')) return compare.respond(route, response)
        return route.fulfill(response)
      }
    }
    unexpected.push(path)
    return route.abort()
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const scenario = process.env.BRIDGE_SCENARIO
  assert(['copy', 'review', 'folders'].includes(scenario))
  const journeys = {
    copy: ['created', 'lost', 'denied', 'stale'],
    review: ['subtree', 'compare'],
    folders: [],
  }
  for (const name of journeys[scenario]) {
    target = 'Recovered/' + name + '.bin'
    await page.goto(origin + '/backup')
    await page
      .getByRole('combobox', { name: 'Backup plan', exact: true })
      .selectOption(process.env.BRIDGE_PLAN)
    await page
      .getByRole('navigation', { name: 'Backup sections' })
      .getByRole('button', { name: 'Restore', exact: true })
      .press('Enter')
    await page.getByLabel('Backup date').selectOption('fixture')
    if (name === 'subtree') {
      await subtree.run(button, {
        plan: process.env.BRIDGE_PLAN,
        snapshot: 'fixture',
        source: 'Album',
        revision: process.env.BRIDGE_REVISION,
      })
      continue
    }
    if (name === 'compare') {
      await compare.run(button)
      continue
    }
    await button('nested').press('Enter')
    await button('Restore as a copy: report.bin').press('Enter')
    const region = page.getByRole('region', { name: 'Restore as a copy' })
    await region.getByLabel('Existing Shared folder').fill('Recovered')
    await region.getByLabel('New file name').fill(name + '.bin')
    await button('Review copy').press('Enter')
    // Enter unmounts the review action immediately. Dispatch once, even on a fast 403.
    const confirm = region.getByRole('button', { name: 'Confirm and create copy', exact: true })
    await expect(confirm).toBeVisible()
    await expect(confirm).toBeEnabled()
    await confirm.focus()
    await expect(confirm).toBeFocused()
    await page.keyboard.press('Enter')
    if (name === 'created') await expect(region.getByText(/Copy created in Shared/)).toBeVisible()
    else
      await expect(region.getByRole('alert')).toContainText(
        name === 'lost' ? 'not confirmed' : 'Nothing was sent',
      )
    if (name === 'lost') await expect(button('Review copy')).toHaveCount(0)
  }
  if (scenario === 'copy') {
    await page.goto(origin + '/files')
    await button('Recovered').click()
    for (const name of ['created', 'lost']) await expect(button(name + '.bin')).toBeVisible()
    for (const name of ['denied', 'stale']) await expect(button(name + '.bin')).toHaveCount(0)
    const ok = [
      ['preview', 200],
      ['read', 200],
      ['create', 201],
    ]
    assert.deepEqual(calls, [
      ...ok,
      ...ok,
      ['preview', 200],
      ['read', 403],
      ['preview', 200],
      ['read', 409],
    ])
    console.error('Protected browser contract', calls)
  }
  if (scenario === 'folders') {
    exports = folderExport(page)
    const verify = await seedUsageTree(process.env.TMPDIR + '/shared')
    await page.goto(origin + '/files')
    const panel = page.locator('[data-entry-details]')
    const act = (name) => panel.getByRole('button', { name, exact: true }).press('Enter')
    async function details(folder) {
      const name = 'Actions for ' + folder
      const menu = page.getByRole('menu', { name, exact: true })
      await button(name).press('Enter')
      await menu.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
      await expect(menu).toHaveCount(0)
    }
    async function measure(folder, count) {
      await details(folder)
      await expect(panel.getByRole('button', { name: 'Calculate size' })).toBeVisible()
      assert.equal(measurements.length, count)
      await act('Calculate size')
    }
    await measure('Documents', 0)
    await expect(panel.getByText('217 B', { exact: true })).toBeVisible()
    await expect(panel.getByText('7 files')).toBeVisible()
    await act('Recalculate')
    try {
      await expect.poll(() => measurements.length).toBe(2)
      await act('Cancel')
      await expect(panel.getByText('Calculation cancelled.')).toBeVisible()
      await act('Close')
      await button('View').click()
      await page.getByRole('menuitemcheckbox', { name: 'Show hidden files' }).click()
      await page.keyboard.press('Escape')
      await measure('Documents', 2)
      await expect(panel.getByText('382 B', { exact: true })).toBeVisible()
    } finally {
      release()
    }
    await expect(panel.getByText('9 files')).toBeVisible()
    await expect(panel.getByText('217 B', { exact: true })).toHaveCount(0)
    await act('Close')
    for (const [name, count, label] of [
      ['Unsupported', 3, /cannot be counted/],
      ['Deep', 4, /Too many entries/],
      ['Revoked', 5, /Access unavailable/],
    ]) {
      await measure(name, count)
      await expect(panel.getByText(label)).toBeVisible()
      await expect(panel.getByText('Largest subfolders')).toHaveCount(0)
      await act('Close')
    }
    assert.deepEqual(
      measurements,
      [
        'Documents&hidden=0',
        'Documents&hidden=0',
        'Documents&hidden=1',
        'Unsupported&hidden=1',
        'Deep&hidden=1',
        'Revoked&hidden=1',
      ].map((q) => '?path=' + q),
    )
    console.error('Explicit folder measurements', measurements)
    await verify()
    await duplicates.run(origin, button, details, act)
    await folders.run(origin, details, act)
    await page.goto(origin + '/files?export')
    await exports.run(button, details)
  }
  if (scenario !== 'copy') assert.deepEqual(calls, [])
  assert.equal(downloads, { copy: 0, review: 2, folders: 3 }[scenario])
  assert.deepEqual(errors, [])
  assert.deepEqual(unexpected, [])
} catch (error) {
  console.error((await page?.locator('body').ariaSnapshot())?.slice(0, 1300))
  throw error
} finally {
  await browser.close()
  responses.close()
}
