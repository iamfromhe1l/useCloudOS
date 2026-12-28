import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

async function openCenter(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open control center' }).press('Enter')
  await expect(page.getByText('No recent system events')).toBeVisible()
  return page.getByRole('dialog', { name: 'Control Center' })
}

async function offer(page: Page, outcome: 'dismissed' | 'failed' | 'accepted') {
  await page.evaluate((choice) => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => {
        document.body.dataset.calls = (Number(document.body.dataset.calls ?? 0) + 1).toString()
        if (choice === 'failed') throw new Error('Synthetic failure')
        if (choice === 'accepted') return { outcome: choice }
      },
      userChoice: Promise.resolve({ outcome: choice }),
    })
    window.dispatchEvent(event)
  }, outcome)
}

for (const theme of ['dark', 'light']) {
  test('manual installation and browser decisions ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    const center = await openCenter(page)
    const guide = center.getByRole('button', { name: 'How to install useCloudOS' })
    const install = center.getByRole('button', { name: 'Install useCloudOS', exact: true })
    const closeGuide = center.getByRole('button', { name: 'Hide installation guide' })
    await expect(install).toHaveCount(0)
    await page.keyboard.press('Tab')
    await expect(guide).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(closeGuide).toHaveAttribute('aria-expanded', 'true')
    for (const label of ['Safari on iPhone', 'Chrome on Android', 'Chrome on desktop']) {
      await expect(center.getByText(label, { exact: true })).toBeVisible()
    }
    await expect(center.getByText(/Share → Add to Home Screen/)).toBeVisible()
    await expect(center.getByText(/Install page as app/)).toBeVisible()
    await expect(center.getByText(/Bookmark this page/)).toBeVisible()
    expect(await center.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    const capture = async (state: string) => {
      if (process.env.INSTALL_EVIDENCE)
        await page.screenshot({
          path:
            process.env.INSTALL_EVIDENCE +
            '/' +
            info.project.name +
            '-' +
            theme +
            '-' +
            state +
            '.png',
          animations: 'disabled',
        })
    }
    await capture('manual')
    const axe = await new AxeBuilder({ page }).analyze()
    expect(axe.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? ''))).toEqual(
      [],
    )
    await closeGuide.press('Space')
    await expect(guide).toBeFocused()
    await offer(page, 'dismissed')
    await expect(page.locator('body')).not.toHaveAttribute('data-calls', /.+/)
    await install.press('Enter')
    await expect(center.getByText(/Installation dismissed/)).toBeVisible()
    await expect(closeGuide).toBeFocused()
    await capture('dismissed')
    await closeGuide.press('Enter')
    await expect(page.locator('body')).toHaveAttribute('data-calls', '1')
    await offer(page, 'failed')
    await install.press('Enter')
    await expect(center.getByText(/could not open the install prompt/)).toBeVisible()
    await expect(closeGuide).toBeFocused()
    await offer(page, 'accepted')
    await install.press('Enter')
    await expect(center.getByText(/Request accepted/)).toBeVisible()
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')))
    await expect(center.getByText(/Request accepted/)).toHaveCount(0)
    await expect(guide).toHaveCount(0)
    await expect(install).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Open control center' })).toBeFocused()
  })
}

for (const signal of ['display', 'navigator', 'insecure']) {
  test('installation signal ' + signal, async ({ page }) => {
    await preparePage(page, 'dark')
    await page.addInitScript((kind) => {
      if (kind === 'display') {
        const original = window.matchMedia.bind(window)
        window.matchMedia = (q) => original(q === '(display-mode: standalone)' ? 'all' : q)
      } else if (kind === 'navigator')
        Object.defineProperty(navigator, 'standalone', { value: true })
      else Object.defineProperty(window, 'isSecureContext', { value: false })
    }, signal)
    const center = await openCenter(page)
    if (signal === 'insecure') {
      await center.getByRole('button', { name: 'How to install useCloudOS' }).click()
      await expect(center.getByText(/may require HTTPS/)).toBeVisible()
      return
    }
    await offer(page, 'accepted')
    await expect(center.getByRole('button', { name: /install useCloudOS/i })).toHaveCount(0)
  })
}
