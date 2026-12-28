import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { plan, syntheticPlan } from './jellyfin-plan.mjs'

const input = readFileSync(new URL('./jellyfin-inputs.json.bytes', import.meta.url))
const fixture = readFileSync(new URL('./jellyfin-synthetic.json.bytes', import.meta.url))
const missing = [
  'WebBase',
  'ServerBase',
  'RuntimeBase',
  'Node',
  'NPM',
  'Dotnet',
  'FFmpeg',
  'Recipe',
  'Toolchain',
  'NPMLock',
  'NPMClosure',
  'NuGetClosure',
  'APTSnapshot',
  'APTClosure',
  'AdditionalDownloads',
  'independentLock',
]

function blocked(raw) {
  for (const render of [plan, syntheticPlan]) {
    const result = render(raw)
    assert.equal(result.status, 'HOLD')
    assert.deepEqual(result.steps, [])
    assert.doesNotMatch(JSON.stringify(result), /secret-marker/)
  }
}

test('checked-in command is offline, blocked, and accepts no switches', () => {
  const file = fileURLToPath(new URL('./jellyfin-plan.mjs', import.meta.url))
  for (const args of [[], ['--push'], ['--execute'], ['--secret-marker']]) {
    const run = spawnSync(process.execPath, [file, ...args], {
      encoding: 'utf8',
      env: { PATH: '' },
      timeout: 5000,
    })
    assert.equal(run.status, 1)
    assert.equal(run.stderr, '')
    assert.deepEqual(JSON.parse(run.stdout), {
      status: 'HOLD',
      blockers: args.length ? ['arguments'] : missing,
      steps: [],
    })
  }
})
test('synthetic plan records exact offline arguments and never emits an artifact claim', () => {
  const a = syntheticPlan(fixture)
  assert.deepEqual(a, syntheticPlan(fixture))
  assert.equal(a.status, 'SYNTHETIC_PLAN_ONLY')
  assert.equal(a.provenanceStatus, 'HOLD')
  assert.equal(a.InputDigest, 'sha256:' + createHash('sha256').update(fixture).digest('hex'))
  assert.deepEqual(a.inputs, JSON.parse(fixture))
  assert.equal(plan(fixture).status, 'HOLD')
  assert.deepEqual(plan(fixture).steps, [])
  assert.equal(a.inputs.Platform, 'linux/amd64')
  assert.deepEqual(a.export, {
    format: 'oci',
    file: 'jellyfin.oci.tar',
    provenance: 'mode=max',
    network: 'none',
    push: false,
    artifactDigest: null,
    subjectDigest: null,
  })
  assert.deepEqual(
    a.steps.map((s) => s.slice(0, 3)),
    [
      ['server', 'apt-get', '--no-download'],
      ['web', 'npm', 'ci'],
      ['web', 'npm', 'run'],
      ['server', 'dotnet', 'restore'],
      ['server', 'dotnet', 'publish'],
      ['runtime', 'apt-get', '--no-download'],
    ],
  )
  assert.ok(a.steps[3].includes('--locked-mode'))
  assert.ok(a.steps[4].includes('--no-restore'))
  assert.equal(a.steps[5].at(-1), 'jellyfin-ffmpeg8=0.0.4-test')
  assert.doesNotMatch(JSON.stringify(a.steps), /docker|--push|--privileged|https?:|[;&|$*]/)
})
test('Go source-only lock stays unresolved and cannot enter synthetic rendering', () => {
  assert.deepEqual(plan(input), { status: 'HOLD', blockers: missing, steps: [] })
  blocked(input)
  const sources = JSON.parse(input)
  const complete = JSON.parse(fixture)
  assert.deepEqual(Object.keys(sources), Object.keys(complete))
  for (const key of ['Candidate', 'Platform', 'Server', 'Web', 'Packaging', 'Dockerfile'])
    assert.equal(sources[key], complete[key])
})
test('missing or substituted inputs, including otherwise valid revisions and digests, fail closed', () => {
  const encode = (v) => Buffer.from(JSON.stringify(v))
  for (const key of Object.keys(JSON.parse(fixture))) {
    const lock = JSON.parse(fixture)
    delete lock[key]
    blocked(encode(lock))
  }
  for (const change of [
    (l) => (l.Server = l.Web),
    (l) => (l.Packaging = l.Server),
    (l) => (l.Platform = 'linux/arm64'),
    (l) => (l.WebBase.Pin = l.RuntimeBase.Pin),
    (l) => (l.RuntimeBase.Platform = 'linux/arm64'),
    (l) => (l.NPM.Digest = l.Dotnet.Digest),
    (l) => (l.APTClosure = l.NuGetClosure),
    (l) => (l.AdditionalDownloads = ''),
    (l) => (l.FFmpeg.Version = '1.2.3;secret-marker'),
    (l) => (l.Recipe = 'sha256:' + 'a'.repeat(64)),
    (l) => (l.privileged = true),
    (l) => (l.push = true),
    (l) => (l.output = '../secret-marker'),
    (l) => (l.Node.argv = ['--network=host']),
  ]) {
    const lock = JSON.parse(fixture)
    change(lock)
    blocked(encode(lock))
  }
})
test('exact bytes bind whitespace, spelling and duplicate members', () => {
  for (const raw of [input, fixture]) {
    blocked(Buffer.concat([raw, Buffer.from('\n')]))
    blocked(Buffer.from(raw.toString().replace('"Web"', '"web"')))
    blocked(Buffer.from(raw.toString().replace('{', '{"Web":"x",')))
  }
  blocked(Buffer.alloc(256 * 1024 + 1))
  blocked(Buffer.from('{'))
})
