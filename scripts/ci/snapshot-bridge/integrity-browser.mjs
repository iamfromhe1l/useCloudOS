import assert from 'node:assert/strict'
import { utimes, writeFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import { appBrowser } from './restore-browser.mjs'
import { identity } from './identical-files.mjs'

const files = ['Receipt + 1.txt', 'Empty.txt']
const bytes = ['abc', '']
const hashes = [
  'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
]
const modifiedAt = '2026-01-01T00:00:00Z'
const mismatch = 'd'.repeat(64)

export function fileIntegrity(page) {
  let next
  let count = 0
  function before(req) {
    assert(next, 'Unsolicited integrity read')
    const { file } = next
    const query = new URLSearchParams({
      path: files[file],
      size: String(bytes[file].length),
      modifiedAt,
      hidden: '0',
    })
    assert.equal(req.method(), 'GET')
    assert.equal(req.postData(), null)
    assert.equal(new URL(req.url()).search, '?' + query)
    assert.equal(req.headers().accept, 'application/json')
    assert(!/[a-f0-9]{64}/i.test(JSON.stringify(req.headers())))
  }
  async function respond(route, response) {
    const { file, action, arrived, release, delivered } = next
    next = undefined
    count++
    assert.equal(response.headers['Cache-Control'], 'no-store')
    if (action === 'deny') {
      assert.equal(response.status, 403)
      assert.deepEqual(JSON.parse(response.body), {
        error: { code: 'PERMISSION_DENIED', message: 'Folder check access unavailable' },
      })
    } else {
      assert.equal(response.status, 200)
      assert.equal(response.body.toString(), JSON.stringify({ sha256: hashes[file] }))
    }
    if (action === 'cancel' || action === 'switch') {
      arrived.resolve()
      await release.promise
    }
    // Negative decoder control only, after verifying the genuine protected response.
    if (action === 'malformed') {
      response.body = Buffer.from(JSON.stringify({ sha256: hashes[file], extra: true }))
      delete response.headers['Content-Length']
    }
    await route.fulfill(response)
    delivered.resolve()
  }

  async function run(origin, details, act) {
    const paths = files.map((name) => process.env.INTEGRITY_ROOT + '/' + name)
    for (const [i, path] of paths.entries()) {
      await writeFile(path, bytes[i], { flag: 'wx' })
      await utimes(path, new Date(modifiedAt), new Date(modifiedAt))
    }
    const fingerprint = () => Promise.all(paths.map(identity))
    const initial = await fingerprint()
    const traffic = []
    const track = (r) => {
      if (new URL(r.url()).pathname.startsWith('/api/')) {
        assert.equal(r.method(), 'GET')
        assert(!/[a-f0-9]{64}/i.test(r.url() + JSON.stringify(r.headers())))
        traffic.push(r.url())
      }
    }
    page.on('request', track)
    await page.goto(origin + '/files?export')
    const section = page.getByRole('region', { name: 'File integrity' })
    const button = section.getByRole('button')
    const code = section.locator('code')
    const input = section.getByLabel('Expected SHA-256')
    async function check(file, action) {
      assert.equal(next, undefined)
      const token = {
        file,
        action,
        arrived: Promise.withResolvers(),
        release: Promise.withResolvers(),
        delivered: Promise.withResolvers(),
      }
      next = token
      await button.press('Enter')
      if (action === 'cancel' || action === 'switch') {
        await token.arrived.promise
        await expect(button).toHaveText('Cancel')
        await expect(code).toHaveCount(0)
        await expect(input).toHaveCount(0)
        if (action === 'cancel') await button.press('Space')
        else {
          await act('Close')
          await expect(section).toHaveCount(0)
          await details(files[1])
          await expect(button).toHaveText('Check file')
        }
        token.release.resolve()
      }
      await token.delivered.promise
    }
    await details(files[0])
    await expect(button).toHaveText('Check file')
    assert.equal(count, 0)
    await check(0, 'success')
    await expect(code).toHaveText(hashes[0])
    const reads = traffic.length
    const local = page.getByRole('region', { name: 'Local copy' })
    async function compare(buffer, message) {
      const before = traffic.length
      await local.locator('input[type=file]').setInputFiles({
        name: 'local-only.bin',
        mimeType: 'application/octet-stream',
        buffer,
      })
      await local.getByRole('button', { name: 'Compare', exact: true }).press('Enter')
      await expect(local.getByRole('status')).toContainText(message)
      assert.equal(traffic.length, before)
    }
    await compare(Buffer.from(bytes[0]), 'Copy matches')
    await compare(Buffer.from('xyz'), 'Copy differs')
    await input.fill('bad')
    await expect(section.getByRole('alert')).toHaveText('Enter 64 hex digits.')
    await input.fill(mismatch)
    await expect(section.getByText('Hashes differ')).toBeVisible()
    await input.fill(hashes[0].toUpperCase())
    await expect(section.getByText('Hashes match')).toBeVisible()
    assert.equal(traffic.length, reads)
    await check(0, 'cancel')
    await expect(section.getByText('Check cancelled.')).toBeVisible()
    await check(0, 'switch')
    await expect(code).toHaveCount(0)
    await check(1, 'success')
    await expect(code).toHaveText(hashes[1])
    await expect(input).toHaveValue('')
    await compare(Buffer.alloc(0), 'Copy matches')
    for (const [action, message] of [
      ['malformed', 'Could not check this file.'],
      ['deny', 'Access denied.'],
    ]) {
      await check(1, action)
      await expect(section.getByText(message)).toBeVisible()
      await expect(local).toHaveCount(0)
      await expect(code).toHaveCount(0)
      await expect(input).toHaveCount(0)
    }
    const storage = await page.evaluate(() =>
      JSON.stringify([localStorage, sessionStorage]).toLowerCase(),
    )
    for (const value of [...hashes, mismatch]) assert(!storage.includes(value))
    page.off('request', track)
    assert.equal(count, 6)
    assert.deepEqual(await fingerprint(), initial)
    console.error(
      'Protected integrity UI: 6 explicit reads, local comparison, cancel, switch, malformed, late denial, unchanged files',
    )
  }
  return { before, respond, run }
}

let scenario
await appBrowser(
  'files',
  async (route, send, url) => {
    const req = route.request()
    assert.equal(req.method(), 'GET')
    assert.equal(req.postData(), null)
    const integrity = url.pathname === '/api/apps/files/integrity'
    if (integrity) scenario.before(req)
    const reply = await send(url.pathname + url.search)
    const response = {
      status: reply.status,
      headers: Object.fromEntries(Object.entries(reply.headers).map(([k, v]) => [k, v.join(', ')])),
      body: Buffer.from(reply.body ?? '', 'base64'),
    }
    if (integrity) return scenario.respond(route, response)
    return route.fulfill(response)
  },
  async (page, origin) => {
    scenario = fileIntegrity(page)
    const panel = page.locator('[data-entry-details]')
    const act = (name) => panel.getByRole('button', { name, exact: true }).press('Enter')
    const details = async (file) => {
      const name = 'Actions for ' + file
      const menu = page.getByRole('menu', { name, exact: true })
      await page.getByRole('button', { name, exact: true }).press('Enter')
      await menu.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
      await expect(menu).toHaveCount(0)
    }
    await scenario.run(origin, details, act)
  },
)
console.log('INTEGRITY_UI_VERIFIED')
