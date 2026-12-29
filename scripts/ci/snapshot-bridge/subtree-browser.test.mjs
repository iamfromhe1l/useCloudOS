import assert from 'node:assert/strict'
import test from 'node:test'
import { URLSearchParams } from 'node:url'

import { checkSubtreeURL } from './subtree-browser.mjs'

test('reviewed folder requires both sentinels, exact scope and a unique revision', () => {
  const point = {
    plan: 'directory',
    snapshot: 'fixture',
    source: 'Album',
    revision: 'a'.repeat(64),
  }
  const path = 'Photos/2025'
  const url = new URL('https://localhost/api/apps/backup/restore')
  url.search = new URLSearchParams({ ...point, file: '.', pick: '.', subtree: path })
  checkSubtreeURL(url, point, path)
  for (const key of url.searchParams.keys()) {
    const other = new URL(url)
    other.searchParams.delete(key)
    assert.throws(() => checkSubtreeURL(other, point, path))
    other.searchParams.append(key, 'wrong')
    assert.throws(() => checkSubtreeURL(other, point, path))
    other.searchParams.append(key, url.searchParams.get(key))
    assert.throws(() => checkSubtreeURL(other, point, path))
  }
  assert.throws(() => checkSubtreeURL(url, point, 'Photos/20250'))
  assert.throws(() => checkSubtreeURL(new URL(url.href.replace('%2F', '/')), point, path))
})
