import { defineConfig } from 'vite'

// Isolated built-preview fixture only. Chromium native attachment navigation
// can leave page-level request interception. Never proxy these fixture
// requests to a backend; only the fictional attachment is served here.
export default defineConfig({
  preview: { proxy: {} },
  plugins: [
    {
      name: 'family-space-synthetic-attachment',
      configurePreviewServer(server) {
        server.middlewares.use((request, response, next) => {
          const url = new URL(request.url ?? '/', 'http://127.0.0.1')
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
