import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { type AppManifest, type PackageMetadata, permissionMetadata } from '@usecloud/manifest'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'
import { capture, registerUnconfirmedDetails } from './store-detail-status.cases'

const scenarios = [
  { trust: 'unsigned', id: 'files', action: 'Install', state: 'install' },
  { trust: 'signed', id: 'containers', action: 'Update', state: 'update' },
  { trust: 'verified', id: 'containers', action: 'Open', state: 'installed' },
] as const

export function registerStoreFriendlyDetailTests() {
  for (const theme of ['light', 'dark'] as const) {
    registerUnconfirmedDetails(theme)
    for (const scenario of scenarios) {
      test('Store friendly details ' + scenario.state + ' in ' + theme, async ({ page }, info) => {
        await preparePage(page, theme)
        const installedManifest: AppManifest = parse(
          await readFile(
            new URL('../../../apps/' + scenario.id + '/manifest/manifest.yaml', import.meta.url),
            'utf8',
          ),
        )
        const manifest = {
          ...installedManifest,
          metadata: {
            ...installedManifest.metadata,
            author: 'Example application author',
            version: scenario.state === 'update' ? '9.0.0' : installedManifest.metadata.version,
          },
        }
        const candidate: PackageMetadata = {
          manifest,
          digest: 'synthetic-package-digest',
          sizeBytes: 1048576,
          trust: scenario.trust,
          ...(scenario.trust === 'unsigned'
            ? {}
            : {
                signature: {
                  publisherName: 'Example signing publisher',
                  publisherId: 'synthetic-publisher',
                  keyId: 'synthetic-key',
                  algorithm: 'Ed25519',
                  digest: 'synthetic-package-digest',
                  signature: 'synthetic-fixture-only',
                },
              }),
        }
        await page.route('**/api/v1/catalog', (route) =>
          route.fulfill({ json: { applications: [candidate], source: 'local' } }),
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

        await page.goto('/store')
        const card = page.locator('[data-catalog-app="' + scenario.id + '"]')
        const details = card.locator('[data-catalog-details]')
        await details.focus()
        await details.press('Enter')
        await expect(
          page.getByRole('heading', { name: manifest.metadata.name, exact: true }),
        ).toBeVisible()
        await expect(page.getByText('Declared author: Example application author')).toBeVisible()
        await expect(page.getByText(manifest.metadata.description, { exact: true })).toHaveCount(1)
        await expect(
          card.getByRole(scenario.action === 'Open' ? 'link' : 'button', {
            name: scenario.action,
            exact: true,
          }),
        ).toBeVisible()
        const accessHeading = page.getByRole('heading', { name: 'Requested access' })
        const primaryAction = card.getByRole(scenario.action === 'Open' ? 'link' : 'button', {
          name: scenario.action,
          exact: true,
        })
        const accessBox = await accessHeading.boundingBox()
        const actionBox = await primaryAction.boundingBox()
        expect(accessBox).not.toBeNull()
        expect(actionBox).not.toBeNull()
        if (info.project.name === 'compact') {
          expect(accessBox!.y).toBeLessThan(actionBox!.y)
        } else {
          expect(actionBox!.y).toBeLessThan(accessBox!.y)
        }
        // Semantic reading order: the requested-access explanation precedes the
        // primary action in the DOM for every viewport, so assistive technology
        // meets the explanation before the action (WCAG 1.3.2). Coordinates above
        // only prove visual order; this proves document order.
        const accessHandle = await accessHeading.elementHandle()
        const actionHandle = await primaryAction.elementHandle()
        expect(accessHandle).not.toBeNull()
        expect(actionHandle).not.toBeNull()
        const accessPrecedesAction = await page.evaluate(
          ([access, action]) =>
            Boolean(access.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING),
          [accessHandle!, actionHandle!],
        )
        expect(accessPrecedesAction).toBe(true)
        // Keyboard: the access explanation is non-interactive, so the primary
        // action is the first focusable control after Back. Keyboard users reach
        // it directly without the reorder trapping or skipping focus.
        await page.getByRole('button', { name: 'All applications' }).focus()
        await page.keyboard.press('Tab')
        await expect(primaryAction).toBeFocused()
        // Reset focus so the evidence captures below show the resting layout,
        // not a keyboard focus ring on the primary action.
        await page.evaluate(() => {
          const active = document.activeElement
          if (active instanceof HTMLElement) active.blur()
        })
        const prefix = scenario.state + '-' + info.project.name + '-' + theme
        await assertShellGeometry(page)
        await capture(page, prefix + '-overview')

        const publisher = page.getByText('Signing publisher', { exact: true }).locator('..')
        await expect(publisher).toContainText(
          scenario.trust === 'unsigned'
            ? 'Not provided in package metadata'
            : 'Example signing publisher',
        )
        await expect(publisher).not.toContainText('Example application author')
        await expect(page.getByText('Verification status', { exact: true })).toBeVisible()
        const expectedTrust =
          scenario.trust === 'unsigned'
            ? 'Unsigned package'
            : scenario.trust === 'signed'
              ? 'Signed publisher'
              : 'Verified publisher'
        await expect(card.getByText(expectedTrust, { exact: true })).toBeVisible()
        await expect(
          page.getByText(
            scenario.trust === 'unsigned'
              ? /no cryptographic publisher signature/
              : scenario.trust === 'signed'
                ? /does not trust this publisher key/
                : /verified against a publisher key trusted by your platform/,
          ),
        ).toBeVisible()
        await page
          .getByRole('heading', { name: 'Publisher and package trust' })
          .evaluate((el) => el.scrollIntoView({ block: 'start' }))
        await capture(page, prefix + '-trust')

        await expect(page.getByRole('heading', { name: 'Requested access' })).toBeVisible()
        if (scenario.state === 'update') {
          await expect(
            page.getByText(/before updating. Existing revoked permissions stay revoked/),
          ).toBeVisible()
          await expect(page.getByText(/before installing/)).toHaveCount(0)
        } else if (scenario.state === 'installed') {
          await expect(page.getByText(/not your current grants/)).toBeVisible()
          await expect(page.getByText(/before installing/)).toHaveCount(0)
        } else {
          await expect(
            page.getByText('Review and grant requested access before installing.'),
          ).toBeVisible()
        }
        for (const id of manifest.permissions) {
          const { title, description } = permissionMetadata[id]
          await expect(page.getByText(title, { exact: true })).toHaveCount(1)
          if (description !== title)
            await expect(page.getByText(description, { exact: true })).toBeVisible()
        }
        await page
          .getByRole('heading', { name: 'Requested access' })
          .evaluate((el) => el.scrollIntoView({ block: 'start' }))
        await capture(page, prefix + '-access')
        const technical = page.getByText('Version, runtime and package size', { exact: true })
        await expect(page.getByText('Package size', { exact: true })).not.toBeVisible()
        await technical.focus()
        await technical.press('Enter')
        await expect(page.getByText('Package size', { exact: true })).toBeVisible()
        await expect(page.getByText('Native application', { exact: true })).toBeVisible()
        await assertShellGeometry(page)
        const { violations } = await new AxeBuilder({ page })
          .include('[data-app-window]')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        expect(
          violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
        ).toEqual([])
        await page.getByRole('button', { name: 'All applications' }).click()
        await expect(details).toBeFocused()
        expect(unexpected).toEqual([])
      })
    }
  }
}
