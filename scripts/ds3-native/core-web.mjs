import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const commit = 'e034af78b2794a59386110fa6b4478e63dd4ae4b'
const origin = 'https://127.0.0.1:8443'
const target = 'http://127.0.0.1:8080'
const marker = '/api/files-acceptance-instance'
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
function requireCheck(ok) {
  if (!ok) throw new Error('Disposable guest prerequisite failed')
}

// Pin every file served, including the HTML fallback and Vite chunks.
export function distDigest(root) {
  const hash = createHash('sha256')
  function visit(path) {
    const file = resolve(root, path)
    const stat = lstatSync(file)
    if (stat.isDirectory()) {
      for (const name of readdirSync(file).sort()) visit(path ? path + '/' + name : name)
    } else {
      requireCheck(stat.isFile())
      hash.update(path + '\0').update(createHash('sha256').update(readFileSync(file)).digest())
    }
  }
  visit('')
  return hash.digest('hex')
}

const binary = '/usr/local/bin/cloud-core'
const proofPath = '/run/usecloud-ds3-core-proof'
let phase = 'guest'
function service() {
  const fields = Object.fromEntries(
    run('systemctl', 'show', 'cloud-core.service', '-p', 'MainPID,InvocationID,ActiveState')
      .split('\n')
      .map((line) => line.split('=')),
  )
  requireCheck(
    fields.ActiveState === 'active' &&
      /^[1-9]\d*$/.test(fields.MainPID) &&
      /^[a-f0-9]{32}$/.test(fields.InvocationID),
  )
  return { pid: fields.MainPID, invocation: fields.InvocationID }
}

function startTicks(pid) {
  const line = readFileSync('/proc/' + pid + '/stat', 'utf8')
  const fields = line.slice(line.lastIndexOf(') ') + 2).split(' ')
  requireCheck(line.startsWith(pid + ' (') && /^[RSD]$/.test(fields[0]) && /^\d+$/.test(fields[19]))
  return fields[19]
}

function inode(stat) {
  requireCheck(stat.isFile() && stat.uid === 0n && !(stat.mode & 0o022n))
  return stat.dev + ':' + stat.ino
}

function installed() {
  return inode(lstatSync(binary, { bigint: true }))
}

export function checkBinding(proof, current, ticks, file, digest, instance) {
  requireCheck(
    proof.pid === current.pid &&
      proof.invocation === current.invocation &&
      proof.ticks === ticks &&
      proof.file === file &&
      proof.instance === instance &&
      /^[0-9a-f]{64}$/.test(digest) &&
      proof.digest === digest,
  )
}

function bindCore(instance, attest) {
  const expected = process.env.USECLOUD_DS3_CORE_SHA256
  const current = service()
  let proof
  if (attest) {
    const exe = '/proc/' + current.pid + '/exe'
    const file = inode(statSync(exe, { bigint: true }))
    proof = {
      ...current,
      instance,
      file,
      ticks: startTicks(current.pid),
      digest: createHash('sha256').update(readFileSync(exe)).digest('hex'),
    }
    requireCheck(inode(statSync(exe, { bigint: true })) === file)
  } else {
    inode(lstatSync(proofPath, { bigint: true }))
    proof = JSON.parse(readFileSync(proofPath, 'utf8'))
  }
  const verify = (live) =>
    checkBinding(proof, live, startTicks(current.pid), installed(), expected, instance)
  verify(current)
  requireCheck(createHash('sha256').update(readFileSync(binary)).digest('hex') === expected)
  verify(service())
  if (attest) writeFileSync(proofPath, JSON.stringify(proof), { flag: 'wx', mode: 0o644 })
  return () => verify(service())
}

export function previewOptions(instance, tls, verify) {
  requireCheck(/^[a-f0-9]{64}$/.test(instance))
  const upstream = { target, changeOrigin: false }
  return {
    configFile: false,
    envFile: false,
    logLevel: 'silent',
    publicDir: false,
    preview: {
      host: '127.0.0.1',
      port: 8443,
      strictPort: true,
      https: tls,
      cors: false,
      proxy: { '/api/': upstream, '/app-assets/': upstream },
    },
    plugins: [
      {
        name: 'ds3-guest',
        configurePreviewServer(server) {
          server.middlewares.use((req, res, next) => {
            if (
              (req.headers[':authority'] ?? req.headers.host) !== '127.0.0.1:8443' ||
              !req.url.startsWith('/') ||
              req.url.startsWith('//')
            ) {
              res.writeHead(400).end()
              return
            }
            try {
              verify()
            } catch {
              res.writeHead(503).end()
              return
            }
            if (req.url !== marker) return next()
            res
              .writeHead(req.method === 'GET' ? 200 : 405, { 'Cache-Control': 'no-store' })
              .end(req.method === 'GET' ? instance : '')
          })
        },
      },
    ],
  }
}

async function start() {
  const attest = process.argv.length === 3 && process.argv[2] === '--attest-core'
  requireCheck(
    attest ? process.getuid() === 0 : process.argv.length === 2 && process.getuid() !== 0,
  )
  const base = '/run/usecloud-ds3-acceptance-instance'
  requireCheck(readFileSync('/proc/1/comm', 'utf8').trim() === 'systemd')
  requireCheck(
    /^13(?:\.|$)/.test(readFileSync('/etc/debian_version', 'utf8').trim()) &&
      ['qemu', 'kvm'].includes(run('systemd-detect-virt', '--vm')),
  )
  requireCheck(
    Object.values(networkInterfaces())
      .flat()
      .every((i) => i.internal),
  )
  const stat = lstatSync(base)
  requireCheck(stat.isFile() && stat.uid === 0 && !(stat.mode & 0o022))
  const instance = readFileSync(base, 'utf8').trim()
  requireCheck(instance === process.env.USECLOUD_DS3_INSTANCE_ID && /^[a-f0-9]{64}$/.test(instance))
  phase = 'binding'
  const verify = bindCore(instance, attest)
  if (attest) return
  phase = 'listener'
  const listeners = run('ss', '-Hlnt', 'sport = :8080').split('\n')
  requireCheck(listeners.length === 1 && listeners[0].split(/\s+/)[3] === '127.0.0.1:8080')
  phase = 'frontend'
  requireCheck(distDigest('dist') === process.env.USECLOUD_DS3_DIST_SHA256)
  requireCheck(process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0')
  phase = 'tls'
  const { preview } = await import('vite')
  await preview(
    previewOptions(
      instance,
      {
        cert: readFileSync('/run/usecloud-ds3-web/cert.pem'),
        key: readFileSync('/run/usecloud-ds3-web/key.pem'),
      },
      verify,
    ),
  )
  phase = 'api'
  const get = (path) =>
    fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(5000) })
  const response = await get('/api/v1/version')
  requireCheck(response.ok)
  const version = await response.json()
  requireCheck([commit, commit.slice(0, 12)].includes(version.commit))
  requireCheck((await get('/api/v1/session')).status === 401)
  requireCheck((await (await get(marker)).text()) === instance)
  phase = 'store'
  const store = await get('/store')
  requireCheck(
    store.ok && Buffer.from(await store.arrayBuffer()).equals(readFileSync('dist/index.html')),
  )
  phase = 'binding'
  verify()
  console.log('DS3 guest Store ready at ' + origin)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  start().catch(() => {
    console.error('DS3 guest Store unavailable: ' + phase)
    process.exit(1)
  })
}
