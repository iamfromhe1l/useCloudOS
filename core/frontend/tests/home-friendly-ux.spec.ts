import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

for (const mode of ['functional', 'visual']) {
  test.describe(mode, () => {
    for (const theme of ['light', 'dark']) {
      test(`Home everyday overview ${theme}`, async ({ page }) => {
        await preparePage(page, theme)
        await page.goto('/')
        const apps = page.getByRole('navigation', { name: 'Desktop applications' })
        const installed = apps.getByRole('link', { name: 'Containers' })
        await expect(installed).toBeVisible()
        await expect(page.getByText('Server responding', { exact: true })).toBeVisible()
        await expect(page.getByText('30 GB available', { exact: true })).toBeVisible()
        await expect(page.getByRole('region', { name: 'System widgets' })).toBeHidden()
        const dock = (await page.locator('[data-dock]').count())
          ? await page.locator('[data-dock]').boundingBox()
          : null
        expect(Boolean(dock)).toBe((page.viewportSize()?.width ?? 1440) >= 600)
        for (const element of [installed, page.getByText('30 GB available', { exact: true })]) {
          const box = await element.boundingBox()
          expect(box!.y + box!.height).toBeLessThan(dock?.y ?? page.viewportSize()!.height)
        }
        await assertShellGeometry(page)
        await page.evaluate(() => document.fonts.ready)
        expect(
          (await new AxeBuilder({ page }).analyze()).violations.filter((violation) =>
            ['serious', 'critical'].includes(violation.impact ?? ''),
          ),
        ).toEqual([])
        if (mode === 'visual')
          await expect.soft(page).toHaveScreenshot(`home-friendly-${theme}.png`)
        const details = page.getByText('Technical details', { exact: true })
        await details.focus()
        await page.keyboard.press('Enter')
        await expect(page.getByRole('region', { name: 'System widgets' })).toBeVisible()
        await expect(page.getByText('4 logical cores')).toBeVisible()
        if (mode === 'visual') {
          const widgets = page.getByRole('region', { name: 'System widgets' })
          const serverCard = widgets.locator('section').filter({
            has: page.getByText('usecloud-dev', { exact: true }),
          })
          await serverCard.scrollIntoViewIfNeeded()
          if (test.info().project.name === 'compact') {
            // The nearest scroll can leave a fractional edge clipped at compact size.
            // Center the card in the scrollable workspace before the strict check.
            await serverCard.evaluate((server) => {
              const workspace = server.closest<HTMLElement>('[data-workspace]')!
              const card = server.getBoundingClientRect()
              const clip = workspace.getBoundingClientRect()
              workspace.scrollBy({
                top: (card.top + card.bottom) / 2 - (clip.top + workspace.clientHeight / 2),
              })
            })
          }
          if (test.info().project.name === 'medium') {
            // At this viewport the two cards occupy successive grid rows.
            // Center the actual union inside the scrollable workspace, leaving
            // space for fractional layout pixels instead of aligning an edge.
            const resourcesCard = widgets.locator('section').filter({
              has: page.getByRole('heading', { name: 'Resources', exact: true }),
            })
            const resources = (await resourcesCard.elementHandle())!
            await serverCard.evaluate((server, resource) => {
              const workspace = server.closest<HTMLElement>('[data-workspace]')!
              const a = server.getBoundingClientRect()
              const b = resource.getBoundingClientRect()
              const clip = workspace.getBoundingClientRect()
              const top = Math.min(a.top, b.top)
              const bottom = Math.max(a.bottom, b.bottom)
              const fit = bottom - top <= workspace.clientHeight
              const center = fit ? (top + bottom) / 2 : (a.top + a.bottom) / 2
              workspace.scrollBy({ top: center - (clip.top + workspace.clientHeight / 2) })
            }, resources)
            await resources.dispose()
            await expect(resourcesCard).toBeInViewport({ ratio: 1 })
          }
          await expect(serverCard).toBeInViewport({ ratio: 1 })
          await expect.soft(page).toHaveScreenshot(`home-details-${theme}.png`)
        }
        await page.keyboard.press('Enter')
        await expect(page.getByRole('region', { name: 'System widgets' })).toBeHidden()
        await installed.click()
        await expect(page).toHaveURL(/\/apps\/containers$/)
      })
      test(`Home clean and unknown ${theme}`, async ({ page }) => {
        await preparePage(page, theme)
        await page.route('**/api/v1/apps', (route) =>
          route.fulfill({
            json: {
              applications: [],
              systemApplications: [
                {
                  id: 'home',
                  name: 'Home',
                  route: '/',
                  icon: 'home',
                  colorRole: 'primary',
                  desktop: false,
                  dock: true,
                },
                {
                  id: 'settings',
                  name: 'Settings',
                  route: '/settings',
                  icon: 'settings',
                  colorRole: 'secondary',
                  desktop: true,
                  dock: true,
                },
                {
                  id: 'store',
                  name: 'Store',
                  route: '/store',
                  icon: 'apps',
                  colorRole: 'tertiary',
                  desktop: true,
                  dock: true,
                },
              ],
            },
          }),
        )
        await page.route('**/api/v1/storage/filesystems', (route) =>
          route.fulfill({ json: { filesystems: [] } }),
        )
        await page.goto('/')
        await expect(page.getByText('Data space unknown')).toBeVisible()
        const store = page.getByRole('link', { name: 'Explore the Store' })
        await expect(store).toBeVisible()
        await assertShellGeometry(page)
        await page.evaluate(() => document.fonts.ready)
        expect(
          (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
            ['serious', 'critical'].includes(v.impact ?? ''),
          ),
        ).toEqual([])
        if (mode === 'visual') await expect.soft(page).toHaveScreenshot(`home-clean-${theme}.png`)
        await store.click()
        await expect(page).toHaveURL(/\/store$/)
      })
      test(`Home unavailable ${theme}`, async ({ page }) => {
        await preparePage(page, theme)
        const recovered = new Map<string, Promise<void>>()
        for (const endpoint of ['apps', 'system/info', 'storage/filesystems']) {
          await page.route('**/api/v1/' + endpoint, async (route) => {
            const gate = recovered.get(endpoint)
            if (gate) {
              await gate
              return route.fallback()
            }
            return route.fulfill({ status: 503, json: { error: { message: 'unavailable' } } })
          })
        }
        await page.goto('/')
        await expect(page.getByText('Server status unavailable')).toBeVisible()
        await expect(page.getByText('Storage unavailable', { exact: true })).toBeVisible()
        await expect(page.getByText('Could not refresh your apps.')).toBeVisible()
        await expect(page.getByRole('link', { name: 'Explore the Store' })).toHaveCount(0)
        await assertShellGeometry(page)
        await page.evaluate(() => document.fonts.ready)
        expect(
          (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
            ['serious', 'critical'].includes(v.impact ?? ''),
          ),
        ).toEqual([])
        if (mode === 'visual')
          await expect.soft(page).toHaveScreenshot(`home-unavailable-${theme}.png`)
        for (const [endpoint, label, success] of [
          ['apps', 'Retry apps', 'Containers'],
          ['system/info', 'Retry server', 'Server responding'],
          ['storage/filesystems', 'Retry storage', '30 GB available'],
        ]) {
          let release = () => {}
          recovered.set(
            endpoint!,
            new Promise<void>((resolve) => {
              release = resolve
            }),
          )

          const retry = page.getByRole('button', { name: label })
          await retry.focus()
          await page.keyboard.press('Enter')
          try {
            await expect(retry).toHaveAttribute('aria-disabled', 'true')
            await expect(retry).toHaveText('Retrying…')
            await expect(retry).toBeFocused()
          } finally {
            release()
          }
          if (endpoint === 'apps') {
            await expect(
              page
                .getByRole('navigation', { name: 'Desktop applications' })
                .getByRole('link', { name: success }),
            ).toBeVisible()
          } else {
            await expect(page.getByText(success!, { exact: true })).toBeVisible()
          }
          await expect(retry).toBeFocused()
        }
      })
      test(`Home cached registry recovery ${theme}`, async ({ page }) => {
        await preparePage(page, theme)
        await page.clock.install({ time: new Date('2026-10-14T20:43:00Z') })
        let fail = false
        await page.route('**/api/v1/apps', (route) =>
          fail
            ? route.fulfill({ status: 503, json: { error: { message: 'unavailable' } } })
            : route.fallback(),
        )
        await page.goto('/')
        const installed = page
          .getByRole('navigation', { name: 'Desktop applications' })
          .getByRole('link', { name: 'Containers' })
        await expect(installed).toBeVisible()
        await expect(page.getByText('Server responding')).toBeVisible()
        await expect(page.getByText('30 GB available', { exact: true })).toBeVisible()
        fail = true
        await page.clock.runFor(32_000)
        await expect(
          page.getByText('Showing last known apps. Could not refresh your apps.'),
        ).toBeVisible()
        await expect(installed).toBeVisible()
        await expect(page.getByRole('link', { name: 'Explore the Store' })).toHaveCount(0)
        await assertShellGeometry(page)
        await page.evaluate(() => document.fonts.ready)
        expect(
          (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
            ['serious', 'critical'].includes(v.impact ?? ''),
          ),
        ).toEqual([])
        if (mode === 'visual') await expect.soft(page).toHaveScreenshot(`home-cached-${theme}.png`)
        await installed.focus()
        fail = false
        await page.clock.runFor(32_000)
        await expect(
          page.getByText('Showing last known apps. Could not refresh your apps.'),
        ).toHaveCount(0)
        await expect(installed).toBeFocused()
      })
    }
  })
}
