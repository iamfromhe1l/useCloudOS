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

test('a return to the network still requires a reachable session', async ({ page, context }) => {
  await preparePage(page, 'dark')
  await page.goto('/settings')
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
  await retry.press('Enter')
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
