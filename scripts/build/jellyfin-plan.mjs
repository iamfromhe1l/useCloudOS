import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// Only upstreamlock.CheckJellyfinBuildInputs reviews declarations. The CLI
// has no independently reviewed complete project lock. Never accept a digest,
// command or validation callback from the caller.
const limit = 256 * 1024
const sourceDigest = 'sha256:a19c2347eb62f42a12bcec13df965d3264b8ba3d33ce985fbcf47e0e6245ab9a'
// Go #234 syntheticInputs(), marshalled with encoding/json/v2 and checked
// separately in Go. Only accessible through the explicit fixture renderer.
const syntheticDigest = 'sha256:663ee52452daabba18f4e877651154eae5a89d8bc08c1cb73b075d66b1c8acf1'

function hold(...blockers) {
  return { status: 'HOLD', blockers, steps: [] }
}

function matches(raw, expected) {
  return (
    Buffer.isBuffer(raw) &&
    raw.length <= limit &&
    'sha256:' + createHash('sha256').update(raw).digest('hex') === expected
  )
}

export function plan(raw) {
  if (!matches(raw, sourceDigest)) return hold('unreviewed-input')
  const sources = JSON.parse(raw)
  const missing = Object.keys(sources).filter((key) => {
    const value = sources[key]
    return value === '' || (typeof value === 'object' && Object.values(value).includes(''))
  })
  return hold(...missing, 'independentLock')
}

// A fixed test vector can exercise rendering but cannot unlock the CLI.
export function syntheticPlan(raw) {
  if (!Buffer.isBuffer(raw) || raw.length > limit) return hold('input')
  const bytes = Buffer.from(raw)
  if (!matches(bytes, syntheticDigest)) return hold('fixture-mismatch')
  const lock = JSON.parse(bytes)
  return {
    status: 'SYNTHETIC_PLAN_ONLY',
    provenanceStatus: 'HOLD',
    InputDigest: syntheticDigest,
    inputs: lock,
    steps: [
      [
        'server',
        'apt-get',
        '--no-download',
        '--no-install-recommends',
        'install',
        'ca-certificates',
        'libicu76',
      ],
      ['web', 'npm', 'ci', '--offline', '--no-audit', '--no-fund', '--ignore-scripts'],
      ['web', 'npm', 'run', 'build:production', '--offline'],
      [
        'server',
        'dotnet',
        'restore',
        'Jellyfin.Server',
        '--locked-mode',
        '--runtime',
        'linux-x64',
        '--source',
        '/inputs/nuget',
      ],
      [
        'server',
        'dotnet',
        'publish',
        'Jellyfin.Server',
        '--no-restore',
        '--runtime',
        'linux-x64',
        '--configuration',
        'Release',
        '--self-contained',
        '--output',
        '/server',
        '-p:DebugSymbols=false',
        '-p:DebugType=none',
      ],
      [
        'runtime',
        'apt-get',
        '--no-download',
        '--no-install-recommends',
        'install',
        'ca-certificates',
        'curl',
        'openssl',
        'locales',
        'libicu76',
        'libfontconfig1',
        'libfreetype6',
        'libjemalloc2',
        'libdrm2',
        'jellyfin-ffmpeg8=' + lock.FFmpeg.Version,
      ],
    ],
    entrypoint: ['/jellyfin/jellyfin'],
    layout: [
      ['/server', '/jellyfin'],
      ['/web/dist', '/jellyfin/jellyfin-web'],
    ],
    export: {
      format: 'oci',
      file: 'jellyfin.oci.tar',
      provenance: 'mode=max',
      network: 'none',
      push: false,
      artifactDigest: null,
      subjectDigest: null,
    },
  }
}

function localInputs() {
  const fd = openSync(
    new URL('./jellyfin-inputs.json.bytes', import.meta.url),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
  try {
    if (!fstatSync(fd).isFile()) return null
    const data = Buffer.alloc(limit + 1)
    const size = readSync(fd, data)
    return size === fstatSync(fd).size ? data.subarray(0, size) : null
  } finally {
    closeSync(fd)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let result = hold('arguments')
  if (process.argv.length === 2) {
    try {
      result = plan(localInputs())
    } catch {
      result = hold('input')
    }
  }
  console.log(JSON.stringify(result))
  process.exitCode = 1
}
