import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import type { AppManifest, PackageMetadata } from '@usecloud/manifest'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

export async function capture(page: Page, name: string) {
  if (!process.env.USECLOUD_STORE_FRIENDLY_EVIDENCE) return
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: resolve(process.env.USECLOUD_STORE_FRIENDLY_EVIDENCE, name + '.png'),
    animations: 'disabled',
  })
}

export function registerUnconfirmedDetails(theme: 'light' | 'dark') {
  test(
    'Store friendly details pending, unavailable, cached and recovered in ' + theme,
    async ({ page }, info) => {
      await preparePage(page, theme)
      const manifest: AppManifest = parse(
        await readFile(
          new URL('../../../apps/containers/manifest/manifest.yaml', import.meta.url),
          'utf8',
        ),
      )
      const candidate: PackageMetadata = {
        manifest: { ...manifest, metadata: { ...manifest.metadata, version: '9.0.0' } },
        digest: 'synthetic-package-digest',
        trust: 'verified',
        signature: {
          publisherName: 'Example signing publisher',
          publisherId: 'synthetic-publisher',
          keyId: 'synthetic-key',
          algorithm: 'Ed25519',
          digest: 'synthetic-package-digest',
          signature: 'synthetic-fixture-only',
        },
      }
      let registryFails = true
      let catalogFails = false
      let release: () => void = () => {}
      const initial = new Promise<void>((resolve) => {
        release = resolve
      })
      const failure = { error: { code: 'UNAVAILABLE', message: 'Temporarily unavailable' } }
      await page.route('**/api/v1/apps', async (route) => {
        await initial
        return registryFails ? route.fulfill({ status: 503, json: failure }) : route.fallback()
      })
      await page.route('**/api/v1/catalog', (route) =>
        catalogFails
          ? route.fulfill({ status: 503, json: failure })
          : route.fulfill({ json: { applications: [candidate], source: 'local' } }),
      )
      await page.route('**/api/v1/apps/containers/update-history', (route) =>
        route.fulfill({ json: { entries: [] } }),
      )
      const unexpected: string[] = []
      await page.route('**/*', (route) => {
        const request = route.request()
        const url = new URL(request.url())
        if (url.origin !== 'http://127.0.0.1:5173' || request.method() !== 'GET') {
          unexpected.push(request.method() + ' ' + url.origin + url.pathname)
          return route.abort()
        }
        return route.fallback()
      })
      const prefix = 'unconfirmed-' + info.project.name + '-' + theme
      const card = page.locator('[data-catalog-app="containers"]')
      const unknown = page.getByText(/This package information is not a confirmation/)
      const checkUnconfirmed = async () => {
        await expect(unknown).toBeVisible()
        await expect(page.getByText(/before installing|before updating/)).toHaveCount(0)
        await expect(card.getByRole('button', { name: /^(Install|Update)$/ })).toHaveCount(0)
        await expect(card.getByRole('link', { name: /^(Open|Manage application)$/ })).toHaveCount(0)
        await assertShellGeometry(page)
      }
      const checkAxe = async () => {
        const { violations } = await new AxeBuilder({ page })
          .include('[data-app-window]')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        expect(
          violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
        ).toEqual([])
      }
      try {
        await page.goto('/store')
        await card.locator('[data-catalog-details]').click()
        await expect(page.getByText(/Checking installed apps/)).toBeVisible()
        await checkUnconfirmed()
        await capture(page, prefix + '-pending')
      } finally {
        release()
      }
      const retryRegistry = page.getByRole('button', { name: 'Retry installed apps' })
      await expect(retryRegistry).toBeVisible({ timeout: 15_000 })
      await expect(page.getByText('Installation and update status are unknown.')).toBeVisible()
      await checkUnconfirmed()
      await checkAxe()
      await capture(page, prefix + '-unavailable')
      registryFails = false
      await retryRegistry.click()
      await expect(card.getByRole('button', { name: 'Update', exact: true })).toBeVisible()
      await expect(page.getByText(/before updating. Existing revoked permissions/)).toBeVisible()
      await expect(unknown).toHaveCount(0)
      await page.getByRole('button', { name: 'Compare update access' }).click()
      const comparison = page.getByRole('region', { name: 'Update comparison' })
      await expect(comparison).toBeVisible()
      registryFails = true
      await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      await expect(page.getByText(/Showing last known installed information/)).toBeVisible({
        timeout: 15_000,
      })
      await expect(card.getByText(/Last known installed .*Catalog version 9.0.0/)).toBeVisible()
      await checkUnconfirmed()
      await checkAxe()
      await expect(comparison).toHaveCount(0)
      await expect(page.getByText(/Comparison unavailable until/)).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Update history' })).toHaveCount(0)
      await capture(page, prefix + '-cached-registry')
      registryFails = false
      await retryRegistry.click()
      await expect(card.getByRole('button', { name: 'Update', exact: true })).toBeVisible()
      catalogFails = true
      await page.clock.setFixedTime(new Date('2026-10-14T20:43:20Z'))
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      await expect(page.getByText(/Showing last known package information/)).toBeVisible({
        timeout: 15_000,
      })
      await expect(card.getByText('Last known verification status', { exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Last known requested access' })).toBeVisible()
      await expect(page.getByText(/Last known result: The package signature/)).toBeVisible()
      await checkUnconfirmed()
      await checkAxe()
      await expect(comparison).toHaveCount(0)
      await expect(page.getByText(/Comparison unavailable until/)).toBeVisible()
      await capture(page, prefix + '-cached-catalog')
      await page
        .getByRole('heading', { name: 'Publisher and package trust' })
        .evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await capture(page, prefix + '-cached-catalog-trust')
      catalogFails = false
      await page.getByRole('button', { name: 'Retry catalog' }).click()
      await expect(card.getByRole('button', { name: 'Update', exact: true })).toBeVisible()
      await expect(page.getByText(/before updating. Existing revoked permissions/)).toBeVisible()
      await expect(page.getByText('Last known verification status', { exact: true })).toHaveCount(0)
      await expect(unknown).toHaveCount(0)
      await checkAxe()
      await expect(comparison).toBeVisible()
      await capture(page, prefix + '-recovered')
      await page.getByRole('button', { name: 'All applications' }).click()
      await expect(card.locator('[data-catalog-details]')).toBeFocused()
      expect(unexpected).toEqual([])
    },
  )
}
