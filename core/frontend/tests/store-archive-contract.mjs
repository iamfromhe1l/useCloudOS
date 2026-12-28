// Driven only by TestStoreArchiveBrowser. The pipe transports actual requests
// and responses in order. No listener, network fallback or recorded API bodies.
import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'
import { chromium, expect } from '@playwright/test'

const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]()
const receive = async () => JSON.parse((await lines.next()).value)
const fields = await receive()
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH })
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(6000)
  const base = '/api/v1/store/releases'
  const exact = base + '/immich/3.4.2'
  const calls = []
  const origin = 'https://localhost'
  let queue = Promise.resolve()
  async function dispatch(route) {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    const path = url.pathname + url.search
    if (path === '/store') return route.fulfill({ path: 'dist/index.html' })
    if (/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path)) return route.fulfill({ path: 'dist' + path })
    if (!path.startsWith('/api/')) return route.abort()
    const method = req.method()
    if (path.startsWith(base)) calls.push(method + ' ' + path)
    process.stdout.write(
      JSON.stringify({
        method,
        path,
        body: req.postData() ?? '',
        origin: req.headers().origin ?? '',
        media: req.headers()['content-type'] ?? '',
      }) + '\n',
    )
    const response = await receive()
    if (path === exact + '/approve') {
      assert.equal(response.status, 204)
      assert.deepEqual(req.postDataJSON(), fields)
      return route.abort('failed')
    }
    if (path === exact + '/review/0') {
      const value = JSON.parse(response.body)
      assert.equal(value.production, 'blocked')
      assert.equal(
        value.package,
        calls.filter((c) => c.endsWith('/review/0')).length === 1
          ? 'signature-matched-offline'
          : 'unknown',
      )
    }
    return route.fulfill({
      status: response.status,
      body: response.body,
      contentType: response.type,
    })
  }
  await page.route('**/*', (route) => (queue = queue.then(() => dispatch(route))))
  await page.goto(origin + '/store')
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('Recipes').click()
  await button('Review releases').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/Installation is blocked/)).toBeVisible()
  await dialog.getByLabel('App ID', { exact: true }).fill('immich')
  await dialog.getByLabel('Exact version').fill('3.4.2')
  await button('Find release').click()
  await button('Approve release').click()
  for (const [label, value] of Object.entries({
    'Archive SHA-256': fields.archiveSha256,
    'Content SHA-256': fields.contentSha256,
    'Signer key ID': fields.signerKeyId,
    'Expires (UTC)': fields.expires,
  })) {
    await dialog.getByLabel(label, { exact: true }).fill(value)
  }
  await dialog.getByRole('checkbox').check()
  await button('Approve release').click()
  await expect(dialog.getByText(/response lost/)).toBeVisible()
  await expect(dialog.getByText('Approval recorded', { exact: true })).toBeVisible()
  await dialog.getByText('Technical details').press('Enter')
  await expect(dialog.locator('details p')).toHaveText('Revision 0')
  await expect(dialog.getByText(fields.expires, { exact: true })).toBeVisible()
  await button('Check archive').click()
  await expect(dialog.getByText('Signature matched offline')).toBeVisible()
  await button('Check archive').click()
  await expect(dialog.getByText('Signature unknown')).toBeVisible()
  await button('Revoke').click()
  await dialog.getByRole('checkbox').check()
  await button('Revoke permanently').click()
  await expect(dialog.getByText(/Permanent\./)).toBeVisible()
  await expect(button('Check archive')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Back', exact: true }).click()
  await dialog.getByRole('button', { name: /expired · 3.4.2/ }).click()
  await expect(dialog.getByText('Approval expired', { exact: true })).toBeVisible()
  await expect(button('Check archive')).toHaveCount(0)
  await page.reload()
  await button('Recipes').click()
  await expect(page.getByText('Explore projects')).toBeVisible()
  await expect(button('Review releases')).toHaveCount(0)
  await queue
  assert.deepEqual(calls, [
    'GET ' + base,
    'GET ' + exact,
    'POST ' + exact + '/approve',
    'GET ' + exact,
    'GET ' + exact + '/review/0',
    'GET ' + exact,
    'GET ' + exact + '/review/0',
    'GET ' + exact,
    'POST ' + exact + '/revoke',
    'GET ' + exact,
    'GET ' + base,
    'GET ' + base + '/expired/3.4.2',
  ])
} finally {
  await browser.close()
  process.stdin.destroy()
}
