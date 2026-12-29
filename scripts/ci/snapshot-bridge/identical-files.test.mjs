import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  checkDeniedScan,
  checkIdenticalFiles,
  checkIncomplete,
  seedIdenticalFiles,
} from './identical-files.mjs'

test('reference groups match the synthetic tree by direct byte comparison', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'duplicate-qa-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const unchanged = await seedIdenticalFiles(root)
  for (const hidden of [false, true]) {
    const entries = await readdir(join(root, 'Albums'), { recursive: true, withFileTypes: true })
    const groups = []
    let files = 0
    for (const entry of entries) {
      const path = join(entry.parentPath, entry.name).slice(root.length + 1)
      if (!entry.isFile() || entry.name.startsWith('.upload-') || (!hidden && path.includes('/.')))
        continue
      files++
      const data = await readFile(join(root, path))
      if (!data.length) continue
      let group = groups.find((g) => g.data.equals(data))
      if (!group) groups.push((group = { data, paths: [] }))
      group.paths.push(path)
    }
    const matches = groups
      .filter((g) => g.paths.length > 1)
      .map((g) => ({ size: g.data.length, paths: g.paths }))
    const duplicateBytes = matches.reduce((n, g) => n + g.size * (g.paths.length - 1), 0)
    const result = {
      path: 'Albums',
      hidden,
      complete: true,
      totals: { files, duplicateBytes, groups: matches },
    }
    checkIdenticalFiles(result, hidden)
    assert.throws(() => checkIdenticalFiles(result, !hidden))
    assert.throws(() => checkIdenticalFiles({ ...result, digest: 'unexpected' }, hidden))
    matches[0].paths.push('Outside/other')
    assert.throws(() => checkIdenticalFiles(result, hidden))
  }
  await unchanged()
  await writeFile(join(root, 'Albums/copy'), 'QA-OMEGA')
  await assert.rejects(unchanged(), /Synthetic source changed/)
})

test('incomplete scans cannot include totals or prior groups', () => {
  for (const reason of ['changed', 'unsupported', 'unavailable', 'limit']) {
    const result = { path: 'Links', hidden: false, complete: false, reason }
    checkIncomplete(result, 'Links', reason)
    assert.throws(() => checkIncomplete({ ...result, totals: {} }, 'Links', reason))
  }
})

test('denial rejects leaked scan details in body and headers', () => {
  for (const status of [401, 403, 404]) {
    const body = '{"error":{"code":"DENIED","message":"Access denied"}}'
    checkDeniedScan(status, status, body, {})
    assert.throws(() => checkDeniedScan(status, status, body, { 'x-digest': 'a'.repeat(64) }))
    assert.throws(() => checkDeniedScan(status, status, '{"totals":{}}', {}))
    assert.throws(() => checkDeniedScan(200, status, body, {}))
  }
})
