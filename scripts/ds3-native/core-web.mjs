import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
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

export function previewOptions(instance, tls) {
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
  const base = '/run/usecloud-ds3-acceptance-instance'
  requireCheck(process.getuid() !== 0 && readFileSync('/proc/1/comm', 'utf8').trim() === 'systemd')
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
  requireCheck(run('systemctl', 'is-active', 'cloud-core.service') === 'active')
  const binary = '/usr/local/bin/cloud-core'
  requireCheck(
    lstatSync(binary).isFile() &&
      createHash('sha256').update(readFileSync(binary)).digest('hex') ===
        process.env.USECLOUD_DS3_CORE_SHA256,
  )
  const listeners = run('ss', '-Hlnt', 'sport = :8080').split('\n')
  requireCheck(listeners.length === 1 && listeners[0].split(/\s+/)[3] === '127.0.0.1:8080')
  requireCheck(distDigest('dist') === process.env.USECLOUD_DS3_DIST_SHA256)
  requireCheck(process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0')
  const { preview } = await import('vite')
  await preview(
    previewOptions(instance, {
      cert: readFileSync('/run/usecloud-ds3-web/cert.pem'),
      key: readFileSync('/run/usecloud-ds3-web/key.pem'),
    }),
  )
  const get = (path) =>
    fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(5000) })
  const response = await get('/api/v1/version')
  requireCheck(response.ok)
  const version = await response.json()
  requireCheck([commit, commit.slice(0, 12)].includes(version.commit))
  requireCheck((await get('/api/v1/session')).status === 401)
  requireCheck((await (await get(marker)).text()) === instance)
  const store = await get('/store')
  requireCheck(
    store.ok && Buffer.from(await store.arrayBuffer()).equals(readFileSync('dist/index.html')),
  )
  console.log('DS3 guest Store ready at ' + origin)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  start().catch(() => {
    console.error(
      'DS3 guest Store unavailable: check isolation, service, build and TLS prerequisites',
    )
    process.exit(1)
  })
}
