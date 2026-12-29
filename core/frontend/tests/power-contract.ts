import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

import { expect, type Locator, type Page, test } from '@playwright/test'

import { mockBackend } from './helpers'

const path = '/api/v1/system/ups'

// Shell fixtures only. Use wall time for the real Go observation timestamps.
// The later route must intercept every UPS request before the generic mock.
type Check = (button: Locator) => Promise<void>

export function registerProtectedPower(journey: (page: Page, check: Check) => Promise<void>) {
  if (!process.env.USECLOUD_HEALTH_BINARY) return
  for (const theme of ['dark', 'light'] as const) {
    test('Protected UPS evidence ' + theme, async ({ page }) => {
      await protectedPower(page, theme, (check) => journey(page, check))
    })
  }
}

async function protectedPower(
  page: Page,
  theme: 'dark' | 'light',
  journey: (check: Check) => Promise<void>,
) {
  const binary = process.env.USECLOUD_HEALTH_BINARY
  if (!binary) throw Error('Missing platform race binary')
  const code = theme === 'dark' ? 403 : 401
  const child = spawn(binary, ['-test.run=^TestPowerContract$', '-test.timeout=30s'], {
    env: { ...process.env, USECLOUD_POWER_PIPE: String(code) },
  })
  const exited = once(child, 'exit')
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  child.stderr.pipe(process.stderr)
  try {
    expect((await lines.next()).value).toBe('protected power ready')
    const unexpected: string[] = []
    const statuses: number[] = []
    let armed = false
    await page.addInitScript((mode) => localStorage.setItem('usecloudos-theme-mode', mode), theme)
    await page.route('**/*', (route) => route.abort())
    await mockBackend(page)
    const dist = new URL('../dist/', import.meta.url)
    await page.route('/', (route) => route.fulfill({ path: new URL('index.html', dist).pathname }))
    await page.route(/^https?:\/\/[^/]+\/assets\/[\w.-]+\.(?:js|css|woff2)$/, (route) =>
      route.fulfill({
        path: new URL(new URL(route.request().url()).pathname.slice(1), dist).pathname,
      }),
    )
    await page.route('**/api/**', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (request.method() !== 'GET' || request.postDataBuffer() !== null) {
        unexpected.push('write')
        return route.abort()
      }
      if (!url.pathname.startsWith(path)) return route.fallback()
      if (!armed || request.url() !== new URL(path, page.url()).href) {
        unexpected.push('unsolicited read')
        return route.abort()
      }
      armed = false
      child.stdin.write(path + '\n')
      const line = await lines.next()
      if (line.done) throw Error('Missing UPS reply')
      const response = JSON.parse(line.value) as {
        status: number
        headers: Record<string, string>
        body: string
      }
      expect(response.body).not.toContain('private-marker')
      if (response.status !== 401) expect(response.headers['cache-control']).toBe('no-store')
      expect(response.headers['set-cookie']).toBeUndefined()
      statuses.push(response.status)
      await route.fulfill(response)
    })
    await page.goto('/')
    await page
      .getByRole('navigation', { name: 'Desktop applications' })
      .getByRole('link', { name: 'Settings' })
      .click()
    await journey(async (button) => {
      await expect(button).toBeEnabled()
      expect(unexpected).toEqual([])
      const count = statuses.length
      armed = true
      await button.press('Enter')
      await expect.poll(() => statuses.length).toBe(count + 1)
      expect(armed).toBe(false)
    })
    expect(statuses).toEqual([...Array<number>(20).fill(200), code])
    expect((await lines.next()).value).toBe('PASS')
    expect((await exited)[0]).toBe(0)
    expect(unexpected).toEqual([])
  } finally {
    child.stdin.end()
    if (child.exitCode === null) child.kill()
  }
}
