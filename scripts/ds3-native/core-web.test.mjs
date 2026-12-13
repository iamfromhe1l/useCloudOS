import assert from 'node:assert/strict'
import test from 'node:test'
import { previewOptions } from './core-web.mjs'

test('loopback Store proxy reserves only the guest marker and preserves Core authority', () => {
  const id = 'a'.repeat(64)
  assert.throws(() => previewOptions('bad', {}))
  const { preview, plugins } = previewOptions(id, {})
  assert.deepEqual(
    [preview.host, preview.port, preview.strictPort, preview.cors],
    ['127.0.0.1', 8443, true, false],
  )
  assert.deepEqual(Object.keys(preview.proxy), ['/api/', '/app-assets/'])
  for (const route of Object.values(preview.proxy))
    assert.deepEqual(route, { target: 'http://127.0.0.1:8080', changeOrigin: false })
  let handle
  plugins[0].configurePreviewServer({
    middlewares: {
      use(fn) {
        handle = fn
      },
    },
  })
  function check(url, headers, method = 'GET') {
    let result
    handle(
      { url, headers, method },
      {
        writeHead(status) {
          return {
            end(value) {
              result = [status, value]
            },
          }
        },
      },
      () => {
        result = 'next'
      },
    )
    return result
  }
  const host = { host: '127.0.0.1:8443' }
  const marker = '/api/files-acceptance-instance'
  assert.deepEqual(check(marker, host), [200, id])
  assert.deepEqual(check(marker, { ':authority': host.host }), [200, id])
  assert.deepEqual(check(marker, { host: 'example.invalid' }), [400, undefined])
  assert.deepEqual(check(marker, host, 'POST'), [405, ''])
  for (const path of [
    '/store',
    '/api/v1/login',
    '/api/v1/session',
    '/app-assets/files/0.6.0/frontend/index.js',
  ])
    assert.equal(check(path, host), 'next')
})
