import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'
import { chromium } from '@playwright/test'

export async function restoreBrowser(dispatch, exercise) {
  return appBrowser('backup', dispatch, async (page, origin) => {
    await page.goto(origin + '/backup')
    await page
      .getByRole('combobox', { name: 'Backup plan', exact: true })
      .selectOption(process.env.BRIDGE_PLAN)
    await page
      .getByRole('navigation', { name: 'Backup sections' })
      .getByRole('button', { name: 'Restore', exact: true })
      .press('Enter')
    await exercise(page)
  })
}

export async function appBrowser(app, dispatch, exercise) {
  const tag = app === 'backup' ? 'usecloud-backup-v0-16-0' : 'usecloud-files-v0-7-0'
  const permissions =
    app === 'backup' ? ['storage.shared.read', 'background.run'] : ['storage.shared.read']
  const input = createInterface({ input: process.stdin })
  const lines = input[Symbol.asyncIterator]()
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
  })
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    page.setDefaultTimeout(6000)
    const errors = []
    page.on('download', () => errors.push('download'))
    page.on('pageerror', (e) => errors.push(e.message))
    const origin = 'https://localhost'
    let queue = Promise.resolve()
    function send(message) {
      const reply = queue.then(async () => {
        console.log(JSON.stringify(message))
        return JSON.parse((await lines.next()).value)
      })
      queue = reply.then(() => {})
      return reply
    }
    await page.route('**/*', async (route) => {
      const req = route.request()
      const u = new URL(req.url())
      const path = u.pathname
      assert.equal(u.origin, origin)
      if (!path.startsWith('/api/')) {
        assert.equal(req.method(), 'GET')
        assert.equal(req.postDataBuffer(), null)
      }
      if (path === '/' + app)
        return route.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><html lang="en" data-theme="dark"><link rel="icon" href="data:,"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/tokens.css"><body style="height:100vh;margin:0"><${tag}></${tag}><script type="module">import '/${app}/index.js';document.querySelector('${tag}').host={version:1,styles:['/${app}/style.css'],permissions:${JSON.stringify(permissions)}}</script>`,
        })
      if (['/theme.css', '/tokens.css'].includes(path))
        return route.fulfill({ path: 'packages/theme/styles' + path })
      if (
        path.startsWith('/' + app + '/') &&
        /^\/[\w-]+\.(js|css)$/.test(path.slice(app.length + 1))
      )
        return route.fulfill({
          path: 'apps/' + app + '/frontend/dist/' + path.slice(app.length + 2),
        })
      return dispatch(route, send, u)
    })
    await exercise(page, origin)
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
    input.close()
    process.stdin.pause()
  }
}
