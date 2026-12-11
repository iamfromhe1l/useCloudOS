import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

for (const theme of ['dark', 'light']) {
  test('populated Home with optional applications in ' + theme, async ({ page }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)
    const applications = await Promise.all(
      ['files', 'backup', 'containers'].map(async (id) => {
        const manifest = parse(
          await readFile(
            new URL('../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
            'utf8',
          ),
        )
        return {
          manifest,
          status: 'running',
          trust: 'unsigned',
          grants: manifest.permissions,
          installedAt: '2026-10-14T00:00:00Z',
          updatedAt: '2026-10-14T00:00:00Z',
          digest: 'fixture-' + id,
        }
      }),
    )
    await page.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: {
          applications,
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
    await page.goto('/')
    const launchers = page.getByRole('navigation', { name: 'Desktop applications' })
    for (const name of ['Files', 'Backup', 'Containers', 'Store', 'Settings']) {
      await expect(launchers.getByRole('link', { name })).toBeVisible()
    }
    await assertShellGeometry(page)
    const violations = (await new AxeBuilder({ page }).analyze()).violations
    expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([])
    await page.screenshot({ path: info.outputPath('populated-home.png'), animations: 'disabled' })
    await expect(page.getByRole('meter', { name: 'Available data storage' })).toHaveAttribute(
      'aria-valuenow',
      '94',
    )
    await expect(page.getByText('30 GB available', { exact: true })).toBeVisible()
    await expect(page.getByText('Server responding', { exact: true })).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(page.locator(':focus-visible')).toBeVisible()
    if (info.project.name === 'compact') {
      await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
      await expect(page.getByRole('meter')).toBeVisible()
      await expect(page.getByRole('link', { name: 'Browse files' })).toBeVisible()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      )
      expect(overflow).toBe(false)
      expect(
        (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
          ['serious', 'critical'].includes(v.impact ?? ''),
        ),
      ).toEqual([])
    }
  })
}
