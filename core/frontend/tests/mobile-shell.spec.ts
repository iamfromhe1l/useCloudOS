import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { preparePage } from './helpers'

for (const theme of ['dark', 'light']) {
  test('shell install and reconnect ' + theme, async ({ page, context }, info) => {
    await preparePage(page, theme)
    await page.goto('/')
    await expect(page.getByText('Server responding', { exact: true })).toBeVisible()
    const manifest = await page.evaluate(async () =>
      (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json(),
    )
    expect(manifest).toMatchObject({ display: 'standalone', start_url: '/', scope: '/' })
    for (const icon of manifest.icons) {
      const size = await page.evaluate(async (src) => {
        const img = new Image()
        img.src = src
        await img.decode()
        return img.naturalWidth + 'x' + img.naturalHeight
      }, icon.src)
      expect(size).toBe(icon.sizes)
    }
    const capture = async (state: string) => {
      if (process.env.MOBILE_EVIDENCE)
        await page.screenshot({
          path:
            process.env.MOBILE_EVIDENCE +
            '/' +
            info.project.name +
            '-' +
            theme +
            '-' +
            state +
            '.png',
        })
    }
    await page.evaluate(() =>
      window.dispatchEvent(
        Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
          prompt: async () => (document.body.dataset.prompt = 'requested'),
        }),
      ),
    )
    await page.getByRole('button', { name: 'Open control center' }).press('Enter')
    const install = page.getByRole('button', { name: 'Install useCloudOS' })
    await expect(install).toBeVisible()
    await expect(page.getByText('Loading controls…')).toHaveCount(0)
    await install.scrollIntoViewIfNeeded()
    await capture('offer')
    await install.press('Enter')
    await expect(page.locator('body')).toHaveAttribute('data-prompt', 'requested')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await context.setOffline(true)
    const dialog = page.getByRole('dialog', { name: 'You’re offline' })
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    await capture('offline')
    expect(
      (await new AxeBuilder({ page }).include('dialog[open]').analyze()).violations.filter((v) =>
        ['critical', 'serious'].includes(v.impact ?? ''),
      ),
    ).toEqual([])
    await context.setOffline(false)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText('Server responding', { exact: true })).toBeVisible()
    await context.setOffline(true)
    await expect(dialog).toBeVisible()
    await page.route('**/api/v1/session', (route) =>
      route.fulfill({ status: 401, json: { error: { message: 'Expired' } } }),
    )
    await context.setOffline(false)
    await expect(page.getByRole('heading', { name: 'Welcome home' })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
}

test('a return to the network still requires a reachable session', async ({
  page,
  context,
}, info) => {
  await preparePage(page, 'dark')
  await page.goto('/settings?section=system')
  await expect(page.getByText('usecloud-dev', { exact: true })).toBeVisible()
  await expect(page.locator('[data-app-window]')).toBeVisible()
  const home = page.getByRole('link', { name: 'Open Home', exact: true })
  await expect(home).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByRole('dialog', { name: 'You’re offline' })).toBeVisible()
  const session = '**/api/v1/session'
  await page.route(session, (route) =>
    route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } }),
  )
  await context.setOffline(false)
  const retry = page.getByRole('button', { name: 'Retry connection' })
  await expect(retry).toBeVisible()
  await page.unroute(session)
  let release!: () => void
  const delay = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/system/info', async (route) => {
    await delay
    await route.fulfill({ json: updated })
  })
  const request = page.waitForRequest('**/api/v1/system/info')
  await retry.press('Enter')
  await request
  await expect(page.getByRole('dialog', { name: 'Checking your connection…' })).toBeVisible()
  if (process.env.MOBILE_EVIDENCE)
    await page.screenshot({
      path: process.env.MOBILE_EVIDENCE + '/' + info.project.name + '-waiting.png',
    })
  release()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText(updated.hostname, { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/settings\?section=system$/)
  await expect(home).toBeVisible()
  await expect(page).toHaveURL(/\/settings/)
  await home.press('Enter')
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeAttached()
})

test('interrupted route download can reload the original path', async ({ page }) => {
  await preparePage(page, 'dark')
  const chunk = '**/src/pages/settings/index.ts*'
  await page.route(chunk, (route) => route.abort('internetdisconnected'))
  await page.goto('/settings')
  const reload = page.getByRole('button', { name: 'Reload useCloudOS' })
  await expect(reload).toBeVisible()
  await page.unroute(chunk)
  await reload.press('Enter')
  await expect(page.locator('[data-app-window]')).toBeVisible()
  await expect(page).toHaveURL(/\/settings/)
})

const updated = {
  hostname: 'updated-home',
  os: { name: 'Debian', version: '13' },
  kernel: { release: 'test', architecture: 'x86_64' },
  uptime_seconds: 60,
}
for (const user of [
  { id: 'member', role: 'admin' },
  { id: 'development', role: 'user' },
]) {
  test('new shell after identity change ' + user.id, async ({ page, context }) => {
    await preparePage(page, 'light')
    await page.goto('/settings?section=system')
    await expect(page.getByText('usecloud-dev', { exact: true })).toBeVisible()
    await page.evaluate(() => {
      document.body.dataset.oldRuntime = 'yes'
    })
    await context.setOffline(true)
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.route('**/api/v1/session', (route) => route.fulfill({ json: user }))
    await page.route('**/api/v1/system/info', (route) => route.fulfill({ json: updated }))
    await context.setOffline(false)
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByText(updated.hostname, { exact: true })).toBeVisible()
    await expect(page.locator('body')).not.toHaveAttribute('data-old-runtime', 'yes')
    await expect(page.getByText('usecloud-dev', { exact: true })).toHaveCount(0)
    await expect(page.locator('[data-app-window]')).toHaveCount(0)
  })
}

for (const endpoint of ['session', 'system/info']) {
  test('bounded retry for ' + endpoint, async ({ page, context }, info) => {
    await preparePage(page, 'dark')
    await page.goto('/settings?section=system')
    await expect(page.getByText('usecloud-dev', { exact: true })).toBeVisible()
    await context.setOffline(true)
    await expect(page.getByRole('dialog')).toBeVisible()
    let release!: () => void
    const delay = new Promise<void>((resolve) => {
      release = resolve
    })
    let delivered!: () => void
    const lateResponse = new Promise<void>((resolve) => {
      delivered = resolve
    })
    const pattern = '**/api/v1/' + endpoint
    await page.route(pattern, async (route) => {
      await delay
      await route.fulfill({
        json:
          endpoint === 'session' ? { id: 'late', role: 'user' } : { ...updated, hostname: 'late' },
      })
      delivered()
    })
    await context.setOffline(false)
    const retry = page.getByRole('button', { name: 'Retry connection' })
    await expect(retry).toBeVisible({ timeout: 20000 })
    if (process.env.MOBILE_EVIDENCE && endpoint === 'session')
      await page.screenshot({
        path: process.env.MOBILE_EVIDENCE + '/' + info.project.name + '-timeout.png',
      })
    await page.unroute(pattern)
    await page.route('**/api/v1/system/info', (route) => route.fulfill({ json: updated }))
    await retry.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText(updated.hostname, { exact: true })).toBeVisible()
    release()
    await lateResponse
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    await expect(page.getByText(updated.hostname, { exact: true })).toBeVisible()
    await expect(page).toHaveURL(/settings\?section=system$/)
  })
}

test('disconnect tears down the installed runtime until identity is confirmed', async ({
  page,
  context,
}) => {
  await preparePage(page, 'dark')
  await page.route('**/app-assets/containers/0.3.0/frontend/index.js*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `customElements.define('usecloud-containers-v0-3-0',class extends HTMLElement {
      connectedCallback(){ this.textContent = this.host.route }
      disconnectedCallback(){ this.dataset.stopped = 'yes' }
    })`,
    }),
  )
  await page.goto('/apps/containers/example?tab=logs')
  const runtime = page.locator('usecloud-containers-v0-3-0')
  await expect(runtime).toHaveText('/example?tab=logs')
  const previous = await runtime.elementHandle()
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/session', async (route) => {
    await pending
    await route.fallback()
  })
  const session = page.waitForRequest('**/api/v1/session')
  await context.setOffline(true)
  await expect(page.getByRole('dialog', { name: 'You’re offline' })).toBeVisible()
  await expect(runtime).toHaveCount(0)
  await context.setOffline(false)
  await session
  await expect(page.getByRole('dialog', { name: 'Checking your connection…' })).toBeVisible()
  expect(await previous.evaluate((el) => el.getAttribute('data-stopped'))).toBe('yes')
  await expect(runtime).toHaveCount(0)
  release()
  await expect(runtime).toHaveText('/example?tab=logs')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
