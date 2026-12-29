import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { expect } from '@playwright/test'

const selected = 'Photos/2025'
const empty = selected + '/Empty'
const oracle = fileURLToPath(new URL('subtree_fixture.py', import.meta.url))

// Identity comes from the protected plan state, never from the outgoing URL.
export function checkSubtreeURL(url, { plan, snapshot, source, revision }, folder) {
  assert.match(revision, /^[0-9a-f]{64}$/)
  assert.equal(url.pathname, '/api/apps/backup/restore')
  assert.equal(url.searchParams.size, 7)
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    plan,
    snapshot,
    source,
    revision,
    file: '.',
    pick: '.',
    subtree: folder,
  })
  assert(url.search.includes('subtree=' + encodeURIComponent(folder)))
}

// Call before() before forwarding any API request, respond() only for subtree.
// The bridge supplies actual statuses in order: two saves, a held success,
// a grant revoked during staging, then invalidation of the reviewed revision.
export function subtreeBrowser(page) {
  const statuses = []
  const held = Promise.withResolvers()
  let identity,
    armed,
    delivered = false,
    active = false
  const downloads = []
  const record = (download) => downloads.push(download)

  function before(req) {
    const url = new URL(req.url())
    if (!active) {
      assert(!url.searchParams.has('subtree'), 'automatic subtree request')
      return
    }
    assert.equal(req.method(), 'GET')
    assert.equal(req.postDataBuffer(), null)
    if (url.pathname === '/api/apps/backup/state') return
    assert.equal(url.pathname, '/api/apps/backup/restore')
    if (!url.searchParams.has('subtree')) {
      assert.equal(url.searchParams.get('browse'), '1')
      assert.deepEqual([...url.searchParams.keys()].sort(), [
        'after',
        'browse',
        'folder',
        'plan',
        'snapshot',
      ])
      return
    }
    assert(armed, 'unrequested folder transfer')
    checkSubtreeURL(url, identity, armed)
    armed = undefined
  }

  async function respond(route, response) {
    const i = statuses.length
    const { status, body } = response
    assert.equal(status, [200, 200, 200, 403, 409][i])
    const headers = Object.fromEntries(
      Object.entries(response.headers).map(([k, v]) => [k.toLowerCase(), v]),
    )
    assert.equal(headers['cache-control'], 'no-store')
    if (status === 200) {
      const folder = i === 1 ? empty : selected
      execFileSync('python3', ['-IB', oracle, 'verify', folder, JSON.stringify(headers)], {
        input: body,
      })
    } else {
      assert.equal(headers['content-disposition'], undefined)
      assert(!headers['content-type']?.includes('application/x-tar'))
      assert(!/ustar|frame\.bin|outside:|Photos\/2025|north|south/.test(body.toString()))
    }
    statuses.push({ status, body })
    if (i === 2) await held.promise
    await route.fulfill(response)
    if (i === 2) delivered = true
  }

  async function run(button, point) {
    active = true
    identity = point
    page.on('download', record)
    const click = (name) => button(name).press('Enter')
    const trigger = button('Download this folder')
    const start = async (folder) => {
      await expect(
        page.getByRole('navigation', { name: 'Snapshot path' }).getByText(folder, { exact: true }),
      ).toBeVisible()
      await expect(trigger).toBeEnabled()
      armed = folder
      await trigger.press('Enter')
    }
    const save = async (folder) => {
      const pending = page.waitForEvent('download')
      await start(folder)
      const file = await pending
      assert.equal(file.suggestedFilename(), 'snapshot-folder.tar')
      assert.equal(await file.failure(), null)
      assert(
        (await readFile(await file.path())).equals(statuses.at(-1).body),
        'download bytes changed',
      )
      await expect(trigger).toBeFocused()
    }
    try {
      await expect(trigger).toHaveCount(0)
      await click('Photos')
      await click('2025')
      await save(selected)
      await click('Empty')
      await expect(page.getByText('This folder is empty.')).toBeVisible()
      await save(empty)
      await click('Up one folder')
      await start(selected)
      await expect.poll(() => statuses.length).toBe(3)
      await click('Cancel')
      await expect(page.getByText('Download cancelled.')).toBeVisible()
      held.resolve()
      await expect.poll(() => delivered).toBe(true)
      await start(selected)
      await expect(page.getByText('Access denied.', { exact: true })).toBeVisible()
      await start(selected)
      await expect(page.getByText(/Snapshot changed or busy/)).toBeVisible()
      await click('Up one folder')
      await expect(button('2025')).toBeVisible()
      assert.deepEqual(
        statuses.map((r) => r.status),
        [200, 200, 200, 403, 409],
      )
      assert.equal(downloads.length, 2)
      assert.equal(armed, undefined)
      console.error(
        'Protected subtree: 5 explicit requests, 2 verified downloads, cancelled, denied, stale',
      )
    } finally {
      held.resolve()
      active = false
      page.off('download', record)
    }
  }
  return { before, respond, run }
}
