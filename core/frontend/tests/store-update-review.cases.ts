import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

export function registerUpdateReview() {
  for (const theme of ['dark', 'light'] as const) {
    test('Read-only Store update comparison in ' + theme, async ({ page }, info) => {
      test.skip(!['desktop', 'compact'].includes(info.project.name))
      await preparePage(page, theme)
      const unexpected: string[] = []
      page.on('request', (request) => {
        if (request.method() !== 'GET' || request.url().includes('/update-attempt/'))
          unexpected.push(request.url())
      })
      const old = parse(
        await readFile(
          new URL('../../../apps/containers/manifest/manifest.yaml', import.meta.url),
          'utf8',
        ),
      )
      const next = {
        ...old,
        metadata: { ...old.metadata, version: '0.4.0' },
        permissions: ['docker.read', 'docker.manage', 'notifications.send'],
      }
      await page.route('**/api/v1/apps', (route) =>
        route.fulfill({
          json: {
            systemApplications: [],
            applications: [
              {
                manifest: old,
                digest: 'previous',
                trust: 'verified',
                status: 'running',
                grants: ['docker.read', 'background.run'],
                effectivePermissions: [],
              },
            ],
          },
        }),
      )
      await page.route('**/api/v1/catalog', (route) =>
        route.fulfill({
          json: {
            applications: [{ manifest: next, digest: 'candidate', trust: 'unsigned' }],
            source: 'local',
          },
        }),
      )
      await page.route('**/api/v1/apps/containers/update-history', (route) =>
        route.fulfill({
          json: {
            entries: [
              { result: 'rolled_back', occurredAt: '2026-01-05T00:00:00Z' },
              { result: 'success', occurredAt: '2026-01-04T00:00:00Z' },
            ],
          },
        }),
      )
      await page.goto('/store')
      const details = page.locator('[data-catalog-app="containers"] [data-catalog-details]')
      await details.press('Enter')
      const toggle = page.getByRole('button', { name: 'Compare update access' })
      const region = page.getByRole('region', { name: 'Update comparison' })
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await expect(region).toHaveCount(0)
      await toggle.press('Space')
      await expect(toggle).toBeFocused()
      await expect(region.getByRole('heading')).toHaveText(
        'Installed ' + old.metadata.version + ' → Target 0.4.0',
      )
      const rows = region.getByRole('listitem')
      await expect(rows).toHaveCount(4)
      for (const [id, label] of [
        ['docker.read', 'Still requested · Granted'],
        ['docker.manage', 'Still requested · Not granted'],
        ['notifications.send', 'New request · Not granted'],
        ['background.run', 'No longer requested · Granted'],
      ] as const) {
        const row = rows.filter({ hasText: id })
        for (const part of label.split(' · '))
          await expect(row.getByText(part, { exact: true })).toBeVisible()
      }
      await expect(rows.filter({ hasText: 'docker.manage' }).getByText('high risk')).toBeVisible()
      await expect(page.getByText('Previous version restored')).toBeVisible()
      await expect(page.getByText(/Latest recorded outcome/)).toHaveCount(1)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await page.evaluate(() => document.fonts.ready)
      await toggle.evaluate((el) => {
        const body = el.closest('[aria-label="Store content"]')
        if (body)
          body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - 8
      })
      await expect(toggle).toBeInViewport()
      if (info.project.name === 'desktop')
        await expect(page.locator('[data-window-titlebar]')).toBeInViewport({ ratio: 1 })
      await assertShellGeometry(page)
      await page.screenshot({ path: info.outputPath('comparison.png'), animations: 'disabled' })
      const enlarged = await page.addStyleTag({ content: 'html {font-size:200%}' })
      expect(await region.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      await enlarged.evaluate((node) => (node as HTMLElement).remove())
      const axe = await new AxeBuilder({ page })
        .include('[data-app-window]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(
        axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious'),
      ).toEqual([])
      await page
        .getByText('Previous version restored')
        .evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: info.outputPath('history.png'), animations: 'disabled' })
      await toggle.press('Enter')
      await expect(toggle).toBeFocused()
      await expect(region).toHaveCount(0)
      await page.getByRole('button', { name: 'All applications' }).press('Enter')
      await expect(details).toBeFocused()
      expect(unexpected).toEqual([])
    })
  }
}
