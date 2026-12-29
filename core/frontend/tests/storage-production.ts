import type { Page } from '@playwright/test'

export async function serveStorageBuild(page: Page) {
  // Count every inventory request against the checked production build. Dev StrictMode
  // aborts and reissues the mount read before the disclosure can be opened.
  const dist = new URL('../dist/', import.meta.url)
  await page.route('/', (route) => route.fulfill({ path: new URL('index.html', dist).pathname }))
  await page.route(/^https?:\/\/[^/]+\/assets\/[\w.-]+\.(?:js|css|woff2)$/, (route) => {
    const path = new URL(route.request().url()).pathname.slice(1)
    return route.fulfill({ path: new URL(path, dist).pathname })
  })
}
