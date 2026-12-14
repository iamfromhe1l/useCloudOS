// Actual standalone build, loaded using its manifest entry in a benign fixture host.
// No backend, package installation, permissions, or host operations.
import { readFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { parseManifest } from '@usecloud/manifest'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('../', import.meta.url))
const parsed = parseManifest(await readFile(path.join(app, 'manifest.yaml'), 'utf8'))
if (!parsed.valid) throw new Error(parsed.errors.join(', '))
const { manifest } = parsed
const frontend = manifest.frontend
if (
  frontend?.type !== 'web-component' ||
  manifest.platform.hostVersion !== 1 ||
  manifest.backend ||
  manifest.permissions.length !== 0
) {
  throw new Error('Expected frontend-only HostContext v1 starter with no permissions')
}
const expectedTag = `usecloud-${manifest.metadata.id}-v${manifest.metadata.version.replaceAll('.', '-')}`
expect(frontend.element).toBe(expectedTag)
const paths = new Map([
  ['/theme.css', [fileURLToPath(import.meta.resolve('@usecloud/theme/css')), 'text/css']],
  ['/tokens.css', [fileURLToPath(import.meta.resolve('@usecloud/theme/tailwind')), 'text/css']],
])
for (const entry of [frontend.entry, ...(frontend.styles ?? [])]) {
  paths.set('/' + entry, [
    path.join(app, 'dist', path.basename(entry)),
    entry.endsWith('.css') ? 'text/css' : 'text/javascript',
  ])
}
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname
  if (pathname === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.end(
      `<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hello fixture</title><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/tokens.css"><style>:root{--font-sans:system-ui,sans-serif;color-scheme:dark}html[data-theme=light]{color-scheme:light}body{margin:0;background:var(--uc-surface);color:var(--uc-on-surface);font-family:var(--font-sans)}main{min-width:0}</style></head><body><main id="mount"></main><script type="module" src="/${frontend.entry}"></script></body></html>`,
    )
    return
  }
  const asset = paths.get(pathname)
  if (!asset) {
    res.writeHead(404)
    res.end()
    return
  }
  try {
    res.setHeader('Content-Type', asset[1])
    res.end(await readFile(asset[0]))
  } catch {
    res.writeHead(404)
    res.end()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({
  executablePath: process.env.HELLO_CHROMIUM ?? '/usr/bin/chromium',
})
try {
  const screenshotDir = process.env.HELLO_SCREENSHOTS
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const errors = [],
    unexpectedRequests = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(
    (url) => url.origin !== origin || url.pathname.startsWith('/api/'),
    (route) => {
      unexpectedRequests.push(new URL(route.request().url()).pathname)
      return route.abort()
    },
  )
  await page.goto(origin)
  await page.evaluate(
    async ({ tag, styles, id }) => {
      const w = globalThis
      await w.customElements.whenDefined(tag)
      const el = w.document.createElement(tag)
      w.helloNavigation = []
      el.host = {
        version: 1,
        applicationId: id,
        route: '/',
        permissions: [],
        theme: { mode: 'dark' },
        styles,
        navigation: { open: (app) => w.helloNavigation.push(app), setRoute: () => {} },
        notifications: { push: async () => {} },
        events: { subscribe: () => () => {} },
      }
      w.helloElement = el
      w.document.querySelector('#mount').append(el)
    },
    {
      tag: frontend.element,
      styles: (frontend.styles ?? []).map((style) => '/' + style),
      id: manifest.metadata.id,
    },
  )
  await expect(page.getByRole('heading', { name: 'Your first app' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open Settings' })).toBeVisible()
  await page.waitForFunction(
    () => globalThis.helloElement.shadowRoot.querySelector('link').sheet !== null,
  )
  const getPrimary = () =>
    page.evaluate(() => {
      const w = globalThis
      return [
        w.getComputedStyle(w.document.documentElement).getPropertyValue('--uc-primary').trim(),
        w.getComputedStyle(w.helloElement).getPropertyValue('--uc-primary').trim(),
      ]
    })
  const dark = await getPrimary()
  expect(dark[0]).toMatch(/^#[0-9a-f]{6}$/i)
  expect(dark[1]).toBe(dark[0])
  if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, 'hello-dark.png') })
  await page.getByRole('button', { name: 'Open Settings' }).click()
  expect(await page.evaluate(() => globalThis.helloNavigation)).toEqual(['settings'])
  const trigger = page.getByRole('button', { name: 'About this example' })
  await trigger.focus()
  await page.keyboard.press('Enter')
  const popup = page.getByRole('dialog', { name: 'About this example' })
  await expect(popup).toBeVisible()
  await expect(popup.getByText('dark', { exact: true })).toBeVisible()
  expect(
    await page.evaluate(() => ({
      inShadow: !!globalThis.helloElement.shadowRoot.querySelector('[role=dialog]'),
      inBody: !!globalThis.document.body.querySelector('[role=dialog]'),
    })),
  ).toEqual({ inShadow: true, inBody: false })
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => {
    const w = globalThis
    w.document.documentElement.dataset.theme = 'light'
    w.helloElement.host = { ...w.helloElement.host, theme: { mode: 'light' }, route: '/example' }
  })
  const light = await getPrimary()
  expect(light[1]).toBe(light[0])
  expect(light[0]).not.toBe(dark[0])
  expect(
    await page.evaluate(() => globalThis.document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390)
  await trigger.click()
  await expect(popup.getByText('light', { exact: true })).toBeVisible()
  if (screenshotDir)
    await page.screenshot({ path: path.join(screenshotDir, 'hello-light-compact-popover.png') })
  await popup.getByRole('button', { name: 'Done' }).click()
  await expect(popup).toHaveCount(0)
  await page.evaluate(() => globalThis.helloElement.remove())
  await page.waitForFunction(
    () =>
      globalThis.helloElement.shadowRoot.querySelector('.usecloud-app-root').childElementCount ===
      0,
  )
  await page.evaluate(() =>
    globalThis.document.querySelector('#mount').append(globalThis.helloElement),
  )
  await expect(page.getByRole('heading', { name: 'Your first app' })).toBeVisible()
  expect(
    await page.evaluate(
      () => globalThis.helloElement.shadowRoot.querySelectorAll('link[rel=stylesheet]').length,
    ),
  ).toBe((frontend.styles ?? []).length)
  expect(errors).toEqual([])
  expect(unexpectedRequests).toEqual([])
  console.log(
    `Chromium ${browser.version()}: manifest entry, inherited dark/light roles, host navigation fixture, Shadow portal, Escape/focus, compact reflow and reconnect PASS`,
  )
  await context.close()
} finally {
  await browser.close()
  server.close()
  await once(server, 'close')
}
