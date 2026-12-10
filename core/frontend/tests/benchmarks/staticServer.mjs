import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'

const distDir = process.argv[2]
const port = Number(process.argv[3])
if (!distDir || !Number.isInteger(port) || port <= 0) {
  console.error('usage: node staticServer.mjs <distDir> <port>')
  process.exit(1)
}

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
}

const server = createServer(async (request, response) => {
  try {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { allow: 'GET, HEAD' })
      response.end()
      return
    }
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const parts = normalize(decodeURIComponent(url.pathname)).split(sep).filter(Boolean)
    if (parts.some((part) => part === '..')) {
      response.writeHead(403)
      response.end()
      return
    }
    let candidate = join(distDir, ...parts)
    let info = await stat(candidate).catch(() => null)
    if (info?.isDirectory()) {
      candidate = join(candidate, 'index.html')
      info = await stat(candidate).catch(() => null)
    }
    if (!info && extname(url.pathname) === '') {
      candidate = join(distDir, 'index.html')
      info = await stat(candidate).catch(() => null)
    }
    if (!info) {
      response.writeHead(404)
      response.end()
      return
    }
    const body = await readFile(candidate)
    response.writeHead(200, {
      'content-type': contentTypes[extname(candidate)] ?? 'application/octet-stream',
      'content-length': body.length,
      'cache-control': 'no-store',
    })
    response.end(request.method === 'HEAD' ? undefined : body)
  } catch {
    response.writeHead(500)
    response.end()
  }
})

server.listen(port, '127.0.0.1', () => {
  console.log('READY ' + port)
})
