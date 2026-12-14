import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

for (const theme of ['light', 'dark']) {
  test(
    'Store fresh-install decision and cancellation ' + theme,
    async ({ page, baseURL }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      await preparePage(page, theme)
      const files = parse(
        await readFile(
          new URL('../../../apps/files/manifest/manifest.yaml', import.meta.url),
          'utf8',
        ),
      )
      const image = 'fixture.invalid/app@sha256:' + 'a'.repeat(64)
      const candidate = {
        manifest: {
          ...files,
          metadata: {
            id: 'fixture-oci',
            name: 'Fixture OCI',
            version: '1.2.3',
            description: 'Fictional app',
            author: 'Declared example author',
          },
          backend: undefined,
          frontend: undefined,
          runtime: { type: 'container', image, internalPort: 8080 },
          permissions: ['storage.app-data', 'network.internet'],
        },
        sizeBytes: 1048576,
        trust: 'verified',
        digest: 'fixture-package',
        signature: {
          publisherName: 'Example signing publisher',
          publisherId: 'example',
          keyId: 'example-key',
          algorithm: 'Ed25519',
          digest: 'fixture-package',
          signature: 'fixture-only',
        },
      }
      await page.route('**/api/v1/catalog', (route) =>
        route.fulfill({ json: { applications: [candidate], source: 'local' } }),
      )
      let inspections = 0
      await page.route('**/api/v1/apps/inspect', (route) => {
        inspections++
        expect(route.request().method()).toBe('POST')
        return route.fulfill({
          json: { manifest: files, trust: 'unsigned', digest: 'fixture-local' },
        })
      })
      const unexpected: string[] = []
      await page.route('**/*', (route) => {
        const request = route.request()
        const url = new URL(request.url())
        if (
          url.origin !== baseURL ||
          (request.method() !== 'GET' &&
            !(request.method() === 'POST' && url.pathname === '/api/v1/apps/inspect'))
        ) {
          unexpected.push(request.method() + ' ' + url.pathname)
          return route.abort()
        }
        return route.fallback()
      })
      await page.goto('/store')
      const card = page.locator('[data-catalog-app="fixture-oci"]')
      const install = card.getByRole('button', { name: 'Install', exact: true })
      await install.press('Enter')
      const dialog = page.getByRole('dialog', { name: 'Install Fixture OCI' })
      await expect(dialog).toBeVisible()
      await expect(dialog.getByText('Store catalog', { exact: true })).toBeVisible()
      await expect(dialog.getByText('Declared example author', { exact: true })).toBeVisible()
      await expect(dialog.getByText(/Verified publisher.*Example signing publisher/)).toBeVisible()
      await expect(dialog.getByText(/Version 1.2.3/)).toBeVisible()
      await expect(dialog.getByText('1.0 MB', { exact: true })).toBeVisible()
      await expect(dialog.getByText(image, { exact: true })).toBeVisible()
      await expect(dialog.getByText(/Installed disk space, memory and CPU/)).toBeVisible()
      await expect(dialog.getByText(/Store application data/)).toBeVisible()
      await expect(dialog.getByText(/Access Internet/)).toBeVisible()
      await expect(dialog.getByText(/Cancel leaves/)).toBeVisible()
      const confirm = dialog.getByRole('button', {
        name: 'Confirm and grant requested permissions',
      })
      await expect(confirm).toBeEnabled()
      expect(
        await dialog.evaluate((element) => {
          const bounds = element.getBoundingClientRect()
          return (
            element.scrollWidth <= element.clientWidth &&
            bounds.left >= 0 &&
            bounds.right <= innerWidth &&
            bounds.top >= 0 &&
            bounds.bottom <= innerHeight
          )
        }),
      ).toBe(true)
      const { violations } = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
      expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([])
      await page.screenshot({ path: info.outputPath('catalog-review.png'), animations: 'disabled' })
      for (
        let i = 0;
        i < 12 && !(await confirm.evaluate((element) => document.activeElement === element));
        i++
      ) {
        await page.keyboard.press('Tab')
      }
      await expect(confirm).toBeFocused()
      await expect(confirm).toBeInViewport()
      await page.keyboard.press('Tab')
      const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true })
      await expect(cancel).toBeFocused()
      await expect(cancel).toBeInViewport()
      await page.screenshot({
        path: info.outputPath('catalog-actions.png'),
        animations: 'disabled',
      })
      await page.keyboard.press('Enter')
      await expect(dialog).toBeHidden()
      await expect(install).toBeFocused()
      await expect(install).toBeVisible()
      await assertShellGeometry(page)
      expect(unexpected).toEqual([])
      expect(inspections).toBe(0)

      await page.getByRole('button', { name: 'Store options' }).click()
      await page.getByRole('menuitem', { name: 'Install from .usecloud file' }).click()
      const sideload = page.getByRole('button', { name: 'Install from .usecloud file' })
      await page.getByLabel('Select application package').setInputFiles({
        name: 'fictional.usecloud',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from('Synthetic inspect only'),
      })
      const local = page.getByRole('dialog', { name: 'Install Files' })
      await expect(local.getByText('Selected .usecloud file', { exact: true })).toBeVisible()
      await expect(local.getByText('Unsigned package', { exact: true })).toBeVisible()
      await expect(local.getByText(/Version 0.7.0/)).toBeVisible()
      await expect(local.getByText('Not reported', { exact: true })).toBeVisible()
      await expect(local.getByText(/Read files in shared storage/)).toBeVisible()
      await expect(local.getByText(/Cancel leaves/)).toBeVisible()
      await page.screenshot({ path: info.outputPath('local-review.png'), animations: 'disabled' })
      await page.keyboard.press('Escape')
      await expect(local).toBeHidden()
      await expect(sideload).toBeFocused()
      expect(inspections).toBe(1)
      expect(unexpected).toEqual([])
    },
  )
}
