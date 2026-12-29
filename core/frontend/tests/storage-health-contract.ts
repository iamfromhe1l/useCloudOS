import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

// The caller owns the private process channel. Only sanitized HTTP responses
// cross it. Chromium never receives the PostgreSQL URL or a session cookie.
type Exchange = (
  path: string,
) => Promise<{ status: number; headers: Record<string, string>; body: string }>

async function openProtectedStorage(page: Page, exchange: Exchange, backing: boolean) {
  const inventory = '/api/v1/storage/devices'
  const calls: string[] = []
  const unexpected: string[] = []
  const expected: string[] = []
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname
    if (
      path.startsWith('/api/v1/storage/') &&
      (r.method() !== 'GET' ||
        (backing && path !== inventory && path !== '/api/v1/storage/filesystems'))
    )
      unexpected.push(r.method() + ' ' + path)
  })
  await page.route('**/api/v1/storage/devices**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname + url.search
    if (
      request.method() !== 'GET' ||
      request.postDataBuffer() !== null ||
      path !== expected.shift()
    ) {
      unexpected.push(request.method() + ' ' + path)
      await route.abort()
      return
    }
    const response = await exchange(path)
    if (response.status !== 401) expect(response.headers['cache-control']).toBe('no-store')
    expect(response.headers['set-cookie']).toBeUndefined()
    calls.push(path)
    await route.fulfill(response)
  })
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Desktop applications' })
    .getByRole('link', { name: 'Settings' })
    .click()
  await page.getByRole('tab', { name: 'Storage', exact: true }).press('Enter')
  const region = page.getByRole('region', { name: 'Storage devices' })
  const view = region.getByRole('button', { name: 'View devices', exact: true })
  await expect(view).toBeVisible()
  const assertIdle = () => {
    expect(unexpected).toEqual([])
    expect(expected).toEqual([])
  }
  assertIdle()
  expected.push(inventory)
  await view.press('Enter')
  await expect(region.getByText('Mounted read-only')).toBeVisible()
  expect(calls).toEqual([inventory])
  assertIdle()
  return {
    region,
    assertIdle,
    async check(buttonName: string) {
      const button = region.getByRole('button', { name: buttonName, exact: true })
      await expect(button).toBeEnabled()
      assertIdle()
      const count = calls.length
      expected.push(backing ? inventory : inventory + '/health?device=sda')
      await button.press('Enter')
      await expect.poll(() => calls.length).toBe(count + 1)
      assertIdle()
    },
  }
}

async function verifyBacking(page: Page, flow: Awaited<ReturnType<typeof openProtectedStorage>>) {
  const panel = flow.region.getByRole('region', { name: 'Storage placement' })
  const control = panel.locator('summary')
  const refresh = () => flow.check('Refresh devices')
  const shared = async () => {
    await expect(control).toContainText('Shared disk · sda')
    await expect(panel).toContainText('Separate hardware and backup protection are unconfirmed.')
    await expect(panel).not.toContainText('Different reported disks')
  }
  await shared()
  await control.press('Enter')
  await expect(panel.getByText('dm-0 → md0 → sda2 → sda', { exact: true })).toBeVisible()
  await expect(panel.getByText('sda1 → sda', { exact: true })).toBeVisible()
  flow.assertIdle()
  for (const label of ['Same mount', 'Same device · two mounts']) {
    await refresh()
    await expect(panel).toContainText(label)
    await shared()
    await control.press('Enter')
    await expect(
      panel.getByRole('heading', { name: 'System and data · Example path' }),
    ).toBeVisible()
    await expect(panel).not.toContainText('dm-0')
  }
  await refresh()
  await expect(control).toContainText('Overlap unknown')
  await control.press('Enter')
  await expect(panel.getByText('Unknown beyond md0')).toBeVisible()
  for (const label of ['Last read', 'Partial reading']) {
    await refresh()
    await expect(flow.region.getByRole('status').filter({ hasText: label })).toBeVisible()
    await expect(panel).toContainText('Backing disks unknown')
    await expect(control).toHaveCount(0)
  }
  await refresh()
  await shared()
  await refresh()
  await expect(
    flow.region.getByText('Refresh failed. These devices may have changed.'),
  ).toBeVisible()
  await expect(panel).toContainText('Backing disks unknown')
  await expect(control).toHaveCount(0)
  await flow.check('Retry devices')
  await shared()
  await refresh()
  await expect(flow.region.getByText('Device access denied.')).toBeVisible()
  await expect(panel).toHaveCount(0)
  await expect(flow.region).not.toContainText(/sda|md0|dm-0/)
  await expect(page.getByRole('group', { name: 'Data space (filesystem /data)' })).toBeVisible()
}

// Set USECLOUD_HEALTH_BINARY to a go test -race -c build of internal/platform
// and USECLOUD_TEST_DATABASE_URL to a disposable local PG cluster.
export function registerProtectedHealth(
  theme: 'light' | 'dark',
  capture: (page: Page, state: string, project: string, theme: string) => Promise<void>,
) {
  const binary = process.env.USECLOUD_HEALTH_BINARY
  if (!binary) return
  for (const backing of [false, true]) {
    const title = backing ? 'Protected storage backing ' : 'Protected drive health '
    test(title + theme, async ({ page }, info) => {
      const code = theme === 'dark' ? 403 : 401
      const child = spawn(binary, ['-test.run=^TestStorageHealthContract$', '-test.timeout=30s'], {
        env: {
          ...process.env,
          USECLOUD_HEALTH_PIPE: String(code),
          USECLOUD_BACKING_PIPE: backing ? '1' : '0',
        },
      })
      const exited = once(child, 'exit')
      const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
      child.stderr.pipe(process.stderr)
      try {
        expect((await lines.next()).value).toBe('protected storage ready')
        await preparePage(page, theme)
        const dist = new URL('../dist/', import.meta.url)
        await page.route('/', (route) =>
          route.fulfill({ path: new URL('index.html', dist).pathname }),
        )
        await page.route(/^https?:\/\/[^/]+\/assets\/[\w.-]+\.(?:js|css|woff2)$/, (route) => {
          const path = new URL(route.request().url()).pathname.slice(1)
          return route.fulfill({ path: new URL(path, dist).pathname })
        })
        const statuses: number[] = []
        const flow = await openProtectedStorage(
          page,
          async (path) => {
            child.stdin.write(path + '\n')
            const line = await lines.next()
            if (line.done) throw Error('Health process ended without response')
            const response = JSON.parse(line.value) as Awaited<ReturnType<Exchange>>
            if (backing && response.status === 503) {
              // Hold the actual error response while inspecting the pending refresh.
              const placement = page.getByRole('region', { name: 'Storage placement' })
              await expect(placement).toContainText('Backing disks unknown')
              await expect(placement.locator('summary')).toHaveCount(0)
            }
            statuses.push(response.status)
            return response
          },
          backing,
        )
        if (backing) {
          await verifyBacking(page, flow)
          expect(statuses).toEqual([...Array<number>(7).fill(200), 503, 200, code])
        } else {
          const panel = flow.region.getByRole('region', { name: 'Drive health' })
          const select = panel.getByRole('combobox', { name: 'Disk' })
          const button = panel.getByRole('button')
          await expect(button).toBeDisabled()
          await select.selectOption('sda')
          await select.press('Tab')
          await expect(button).toBeFocused()
          flow.assertIdle()
          const verify = async (label: string) => {
            await flow.check(statuses.length === 1 ? 'Check health' : 'Check again')
            await expect(panel.getByText(label, { exact: true })).toBeVisible()
          }
          await verify('Health unavailable')
          await verify('Current check passed')
          await expect(panel.getByText('Previous warning')).toBeVisible()
          await expect(panel.getByText('37 °C')).toBeVisible()
          await panel.scrollIntoViewIfNeeded()
          await capture(page, 'protected-history', info.project.name, theme)
          await verify('Partial reading · Current check failed')
          await expect(panel.locator('time')).toHaveAttribute('datetime', /Z$/)
          await expect(panel.getByText('History unknown')).toBeVisible()
          await expect(panel.getByText('Temperature unknown')).toBeVisible()
          await capture(page, 'protected-partial', info.project.name, theme)
          await verify('Current check failed')
          await expect(panel.getByText('0 °C')).toBeVisible()
          await expect(panel.getByText('History unknown')).toBeVisible()
          for (const label of [
            'Reading out of date',
            'Health unknown',
            'Check timed out',
            'Health unknown',
            'Health access denied',
          ]) {
            await verify(label)
            await expect(panel.locator('time')).toHaveCount(0)
            await expect(panel.getByText(/°C|passed|failed|Previous warning/)).toHaveCount(0)
          }
          await flow.check('Check again')
          await expect(panel).toHaveCount(0)
          await expect(flow.region.getByText('Device access denied.')).toBeVisible()
          await expect(flow.region.getByRole('button', { name: 'Retry devices' })).toBeFocused()
          await expect(
            page.getByRole('group', { name: 'Data space (filesystem /data)' }),
          ).toBeVisible()
          expect(statuses).toEqual([...Array<number>(10).fill(200), code])
        }
        expect((await lines.next()).value).toBe('PASS')
        expect((await exited)[0]).toBe(0)
        flow.assertIdle()
      } finally {
        child.stdin.end()
        if (child.exitCode === null) child.kill()
      }
    })
  }
}
