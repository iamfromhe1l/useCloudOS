import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import test from 'node:test'
import { comparisons, hash, png, verify } from './home-evidence.mjs'

const baseline = resolve('core/frontend/tests/__screenshots__/compact')
const matrix = ['light', 'dark'].flatMap((theme) => [
  ['Home everyday overview ' + theme, ['friendly-' + theme, 'details-' + theme]],
  ['Home clean and unknown ' + theme, ['clean-' + theme]],
  ['Home unavailable ' + theme, ['unavailable-' + theme]],
  ['Home cached registry recovery ' + theme, ['cached-' + theme]],
])
matrix.push(['very long system strings', ['long-values']])
const rows = matrix.map(([title, names]) => ({
  title,
  project: 'compact',
  viewport: { width: 390, height: 844 },
  status: 'passed',
  screenshots: names.map((name) => ({ file: 'home-' + name + '.png', status: 'passed' })),
}))
const compare = (data, files = []) => comparisons('compact', data, files, baseline)
test('all eleven strict comparisons, no invented actual on success', () => {
  const result = compare(rows)
  assert.equal(result.length, 11)
  assert(result.every((item) => item.actual === null && item.diff === null && !item.completeTriple))
})
test('missing, duplicate, wrong viewport or unexecuted controls cannot pass', () => {
  for (const mutate of [
    (x) => x.pop(),
    (x) => (x[1] = x[0]),
    (x) => x[0].viewport.width++,
    (x) => x[0].screenshots.pop(),
    (x) => (x[0].screenshots[0].status = 'failed'),
  ]) {
    const data = structuredClone(rows)
    mutate(data)
    assert.throws(() => compare(data))
  }
})
test('mismatch requires complete triple, matching reference and unique slots', () => {
  const data = structuredClone(rows)
  data[1].status = data[1].screenshots[0].status = 'failed'
  const files = ['expected', 'actual', 'diff'].map((kind) => ({
    path: 'case/home-clean-light-' + kind + '.png',
    sha256:
      kind === 'expected' ? png(resolve(baseline, 'home-clean-light.png')).sha256 : hash(kind),
  }))
  const clean = compare(data, files).find((item) => item.name === 'home-clean-light')
  assert(clean.completeTriple && clean.assertion === 'failed')
  const [expected] = data[1].screenshots
  for (const [reason, screenshots] of [
    ['unknown', [expected, { ...expected, file: 'unexpected.png' }]],
    ['other case', [expected, { ...expected, file: 'home-friendly-light.png' }]],
    ['duplicate', [expected, expected]],
    ['missing', []],
    ['wrong theme', [{ ...expected, file: 'home-clean-dark.png' }]],
  ]) {
    const invalid = structuredClone(data)
    invalid[1].screenshots = screenshots
    assert.throws(() => compare(invalid, files), /assertion names/, reason)
  }
  assert(
    !compare(data, files.slice(0, 2)).find((item) => item.name === 'home-clean-light')
      .completeTriple,
  )
  assert.throws(() => compare(data, [...files, files[0]]))
  assert.throws(() => compare(rows, files))
  files[0].sha256 = hash('other')
  assert.throws(() => compare(data, files))
})
test('independent digest, exact run identity and closed inventory', (t) => {
  const dir = mkdtempSync(resolve(tmpdir(), 'home-review-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const identity = {
    head: 'head',
    base: 'base',
    checkout: 'merge',
    run: '12',
    attempt: '1',
    viewport: 'compact',
  }
  const raw = JSON.stringify({ ...identity, rows, comparisons: compare(rows), files: [] })
  writeFileSync(resolve(dir, 'manifest.json'), raw)
  const check = (digest = hash(raw), meta = identity) => verify(dir, digest, meta, baseline)
  assert.equal(check().length, 11)
  assert.throws(() => check(hash('stale')))
  for (const key of Object.keys(identity))
    assert.throws(() => check(hash(raw), { ...identity, [key]: 'wrong' }))
  const file = resolve(dir, 'unexpected.png')
  copyFileSync(resolve(baseline, 'home-clean-dark.png'), file)
  assert.throws(() => check())
  symlinkSync(file, resolve(dir, 'link'))
  assert.throws(() => png(resolve(dir, 'link')))
})
