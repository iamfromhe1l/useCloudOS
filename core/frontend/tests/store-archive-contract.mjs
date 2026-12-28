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
  const candidate = '/api/v1/store/candidates/jellyfin'
  let project
  const reads = []
  const calls = []
  const origin = 'https://localhost'
  let queue = Promise.resolve()
  async function dispatch(route) {
    const req = route.request()
    const url = new URL(req.url())
    assert.equal(url.origin, origin)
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
        accept: req.headers().accept ?? '',
        media: req.headers()['content-type'] ?? '',
      }) + '\n',
    )
    const response = await receive()
    if (path === candidate) {
      assert.equal(method, 'GET')
      assert.equal(req.postData(), null)
      assert.equal(req.headers().accept, 'application/json; profile="jellyfin-build-v1"')
      reads.push(response.status)
      if (reads.length <= 2) {
        assert.equal(response.status, 200)
        const evidence = JSON.parse(response.body)
        assert.equal(evidence.projectBuild.status, 'HOLD')
        assert.equal(evidence.projectBuild.blockers.length, 16)
        if (reads.length === 1) project = evidence.projectBuild
        else assert.deepEqual(evidence.projectBuild, project)
        assert.equal(evidence.digest, 'metadata-match-only')
        assert.equal(evidence.provenance, 'unproven')
        assert.equal(evidence.package, null)
        assert.equal(evidence.approval, 'none')
        assert.equal(evidence.installation, 'blocked')
        assert.deepEqual(evidence.proposed, {
          '/config': 'retained',
          '/cache': 'separate',
          '/media': 'read-only',
          lan: 'default-off',
        })
        for (const key of ['placement', 'runtime', 'backup', 'network'])
          assert.equal(evidence[key], 'unknown')
        if (reads.length === 2) return route.abort('failed')
      } else assert.equal(response.status, 401)
    }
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
  const summary = page.locator('summary').filter({ hasText: 'Jellyfin' })
  await summary.press('Enter')
  const check = button('Check evidence')
  await expect(check).toBeVisible()
  assert.deepEqual(reads, [])
  const dialog = page.getByRole('dialog')
  await check.press('Enter')
  await expect(dialog).toHaveAccessibleName('Jellyfin · v12.4')
  for (const text of [
    'Offline snapshot · Installation blocked',
    'Metadata match only',
    'Origin unproven',
    'No Store package, signature evidence or approval.',
    'Proposed setup',
    'Read-only',
    'Retained',
    'Separate',
    'Off by default',
    'Placement, runtime, backup and network unknown. Playback untested.',
  ]) {
    await expect(dialog.getByText(text, { exact: true })).toBeVisible()
  }
  const build = dialog.getByRole('region', { name: 'Project build' })
  await expect(build.getByText('On hold · 16 blockers')).toBeVisible()
  await expect(build.getByText('No publisher, output digest or package.')).toBeVisible()
  await expect(build.getByRole('listitem')).toHaveText([
    /Base images\s*3$/,
    /Build tools\s*6$/,
    /Dependencies\s*6$/,
    /Independent lock\s*1$/,
  ])
  await build.getByText('Build sources').press('Enter')
  await expect(build.getByText(/Origin is unproven/)).toBeVisible()
  const { candidate: id, platform, server, web, packaging, dockerfile, blockers } = project
  await expect(build.locator('dd code')).toHaveText([
    id,
    platform,
    server,
    web,
    packaging,
    dockerfile,
    blockers.slice(0, 3).join(', '),
    blockers.slice(3, 9).join(', '),
    blockers.slice(9, 15).join(', '),
    blockers[15],
  ])
  await build.getByText('Build sources').press('Enter')
  await dialog.getByText('Technical details').press('Enter')
  await expect(dialog.getByText('ghcr.io/jellyfin/jellyfin:12.4')).toBeVisible()
  await expect(
    dialog.getByText('sha256:7da5184caa38c553f219f6772476540081f392a68049e2b68c923f6daf877f8e'),
  ).toBeVisible()
  assert.deepEqual(reads, [200])
  await button('Check again').click()
  await expect(dialog.getByRole('alert')).toHaveText('Evidence unavailable. Nothing confirmed.')
  await expect(dialog).toHaveAccessibleName('Jellyfin')
  await expect(build).toHaveCount(0)
  await expect(dialog.getByText('Metadata match only')).toHaveCount(0)
  assert.deepEqual(reads, [200, 200])
  assert.deepEqual(calls, [])
  await button('Retry').click()
  await expect(dialog.getByRole('alert')).toHaveText('Administrator access required.')
  await expect(dialog).toHaveAccessibleName('Jellyfin')
  await expect(build).toHaveCount(0)
  await expect(button('Retry')).toHaveCount(0)
  await expect(dialog.getByText('Proposed setup')).toHaveCount(0)
  await page.reload()
  await button('Recipes').click()
  await button('Review releases').click()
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
  await summary.press('Enter')
  await expect(check).toHaveCount(0)
  await queue
  assert.deepEqual(reads, [200, 200, 401])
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
