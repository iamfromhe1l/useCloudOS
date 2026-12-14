import { defineConfig } from 'vite'

// Isolated built-preview fixture only. Chromium native attachment navigation
// can leave page-level request interception. Never proxy these fixture
// requests to a backend; only the fictional attachment is served here.
const pilotAttachments = new Map<string, Buffer>()
const pilotPaths = new Set(['pilot-folder-0/Itinerary.txt', 'pilot-folder-1/Private note.txt'])

export default defineConfig({
  preview: { proxy: {} },
  plugins: [
    {
      name: 'family-space-synthetic-attachment',
      configurePreviewServer(server) {
        server.middlewares.use((request, response, next) => {
          const url = new URL(request.url ?? '/', 'http://127.0.0.1')
          const pilotKey = url.searchParams.get('folder') + '/' + url.searchParams.get('path')
          if (url.pathname === '/api/apps/files/family/content' && pilotPaths.has(pilotKey)) {
            if (request.method === 'PUT') {
              const chunks: Buffer[] = []
              let length = 0
              request.on('data', (chunk: Buffer) => {
                length += chunk.length
                if (length <= 4096) chunks.push(chunk)
              })
              request.on('end', () => {
                if (length > 4096) {
                  response.statusCode = 413
                } else {
                  pilotAttachments.set(pilotKey, Buffer.concat(chunks))
                  response.statusCode = 204
                }
                response.end()
              })
              return
            }
            if (request.method === 'GET') {
              const bytes = pilotAttachments.get(pilotKey)
              if (!bytes) {
                response.statusCode = 404
                response.end()
                return
              }
              response.setHeader('Content-Type', 'application/octet-stream')
              response.setHeader(
                'Content-Disposition',
                'attachment; filename="' + pilotKey.split('/').at(-1) + '"',
              )
              response.end(bytes)
              return
            }
          }
          if (
            request.method === 'GET' &&
            url.pathname === '/api/apps/files/family/content' &&
            url.searchParams.get('folder') === 'sam-folder' &&
            url.searchParams.get('path') === 'Documents/Fictional.txt'
          ) {
            response.setHeader('Content-Type', 'application/octet-stream')
            response.setHeader('Content-Disposition', 'attachment; filename="Fictional.txt"')
            response.end('Fictional content only')
            return
          }
          if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/app-assets/')) {
            response.statusCode = 503
            response.end('Unhandled synthetic fixture request')
            return
          }
          next()
        })
      },
    },
  ],
})
