import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

export const projects = {
  compact: [390, 844],
  medium: [768, 1024],
  desktop: [1440, 900],
  large: [1920, 1080],
}
export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const cases = [
  ['Home everyday overview', ['friendly', 'details']],
  ['Home clean and unknown', ['clean']],
  ['Home unavailable', ['unavailable']],
  ['Home cached registry recovery', ['cached']],
].flatMap(([title, names]) =>
  ['light', 'dark'].map((theme) => ({
    title: title + ' ' + theme,
    theme,
    names: names.map((name) => 'home-' + name + '-' + theme),
  })),
)
cases.push({ title: 'very long system strings', theme: 'dark', names: ['home-long-values'] })

export function png(path) {
  const stat = lstatSync(path)
  assert(stat.isFile() && stat.size <= 5 * 1024 * 1024, 'invalid or oversized screenshot')
  const bytes = readFileSync(path)
  assert(
    bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
    'invalid PNG signature',
  )
  return { bytes: bytes.length, sha256: hash(bytes) }
}

export function comparisons(viewport, rows, files, baseline) {
  const selected = rows.filter((row) => row.project === viewport)
  const [width, height] = projects[viewport]
  assert.equal(selected.length, cases.length, 'incomplete Home matrix')
  const pending = new Map(files.map((file) => [file.path.split('/').at(-1), file]))
  assert.equal(pending.size, files.length, 'duplicate screenshot')
  pending.delete('home-long-kernel.png')
  const result = cases.flatMap(({ title, names, theme }) => {
    const matches = selected.filter((row) => row.title === title)
    assert.equal(matches.length, 1, 'missing or duplicate Home case')
    const [row] = matches
    assert.deepEqual(row.viewport, { width, height })
    assert(['passed', 'failed', 'timedOut', 'skipped', 'interrupted'].includes(row.status))
    if (row.status === 'passed' || row.status === 'failed') {
      assert.deepEqual(
        row.screenshots.map((step) => step.file).sort(),
        names.map((name) => name + '.png').sort(),
        'unexpected screenshot assertion names for ' + title,
      )
    }
    return names.map((name) => {
      const steps = row.screenshots.filter((step) => step.file === name + '.png')
      assert(steps.length <= 1, 'duplicate assertion')
      const assertion = steps[0]?.status ?? 'not-run'
      if (row.status === 'passed') assert.equal(assertion, 'passed', 'missing strict check')
      const expected = png(resolve(baseline, name + '.png')).sha256
      const lookup = (kind) => {
        const key = name + '-' + kind + '.png'
        const file = pending.get(key)
        pending.delete(key)
        return file?.sha256 ?? null
      }
      const reference = lookup('expected'),
        actual = lookup('actual'),
        diff = lookup('diff')
      if (reference) assert.equal(reference, expected, 'Playwright reference differs from checkout')
      if (row.status === 'passed')
        assert(!actual && !diff && !reference, 'contradictory screenshot evidence')
      return {
        name,
        theme,
        assertion,
        firstTest: row.status,
        expected,
        actual,
        diff,
        completeTriple: Boolean(reference && actual && diff),
      }
    })
  })
  assert.equal(pending.size, 0, 'unexpected screenshot')
  return result
}

// Review downloaded files against the digest independently recorded in Actions.
export function verify(directory, digest, identity, baseline) {
  const raw = readFileSync(resolve(directory, 'manifest.json'))
  assert.equal(hash(raw), digest, 'manifest digest mismatch')
  const manifest = JSON.parse(raw)
  for (const key of ['head', 'base', 'checkout', 'viewport', 'run', 'attempt'])
    assert.equal(manifest[key], identity[key], key)
  const inventory = []
  for (const dir of readdirSync(directory, { withFileTypes: true })) {
    if (dir.name === 'manifest.json') continue
    assert(dir.isDirectory())
    for (const file of readdirSync(resolve(directory, dir.name), { withFileTypes: true })) {
      assert(file.isFile() && inventory.length < 34)
      inventory.push({
        path: dir.name + '/' + file.name,
        ...png(resolve(directory, dir.name, file.name)),
      })
    }
  }
  assert.deepEqual(
    inventory.sort((a, b) => a.path.localeCompare(b.path)),
    manifest.files,
  )
  const checks = comparisons(identity.viewport, manifest.rows, inventory, baseline)
  assert.deepEqual(checks, manifest.comparisons)
  return checks
}

export function fonts() {
  const run = (command, args) =>
    execFileSync(command, args, { encoding: 'utf8', maxBuffer: 1024 * 1024 }).trim()
  const inventory = run('fc-list', ['--format=%{family}: %{style}: %{fontversion}\\n'])
    .split('\n')
    .sort()
  assert(inventory[0])
  return {
    count: inventory.length,
    sha256: hash(inventory.join('\n')),
    sans: run('fc-match', ['--format=%{family}: %{style}: %{fontversion}', 'sans-serif']),
  }
}
