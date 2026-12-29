import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { closeApplication } from './compact-shell-fixture'
import { assertShellGeometry, preparePage } from './helpers'

for (const theme of ['light', 'dark']) {
  test('installed applications shape Home in ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    const installed = await Promise.all(
      ['files', 'backup', 'containers'].map(async (id) => ({
        manifest: parse(
          await readFile(
            new URL('../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
            'utf8',
          ),
        ),
        status: 'running',
        trust: 'unsigned',
        grants: ['storage.shared.read', ...(id === 'backup' ? ['background.run'] : [])],
        installedAt: '',
        updatedAt: '',
        digest: 'fixture',
      })),
    )
    let populated = false
    await page.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: {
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
          applications: populated ? installed : [],
        },
      }),
    )
    for (const state of ['clean', 'populated']) {
      populated = state === 'populated'
      await page.goto('/')
      const apps = page.getByRole('navigation', { name: 'Desktop applications' })
      await expect(apps.getByRole('link')).toHaveCount(populated ? 5 : 2)
      const quickActions = page.getByRole('navigation', { name: 'App shortcuts' })
      if (populated) {
        await expect(quickActions.getByRole('link', { name: 'Browse files' })).toHaveAttribute(
          'href',
          '/apps/files',
        )
        await expect(quickActions.getByRole('link', { name: 'Open Backup' })).toHaveAttribute(
          'href',
          '/apps/backup',
        )
      } else {
        await expect(quickActions).toHaveCount(0)
      }
      await expect(page.getByRole('meter')).toBeVisible()
      await assertShellGeometry(page)
      const dest = process.env.USECLOUD_DS3_SHELL_EVIDENCE
      if (dest) {
        await mkdir(dest, { recursive: true })
        await page.evaluate(() => document.fonts.ready)
        await page.mouse.move(1, 1)
        await expect(page.getByRole('tooltip')).toHaveCount(0)
        await page.screenshot({
          path: join(dest, info.project.name + '-' + theme + '-' + state + '.png'),
        })
        if (populated) {
          await apps.getByRole('link', { name: 'Containers' }).click()
          await expect(page.getByText('example-container', { exact: true })).toBeVisible()
          await page.mouse.move(1, 1)
          await expect(page.getByRole('tooltip')).toHaveCount(0)
          await page.screenshot({
            path: join(dest, info.project.name + '-' + theme + '-window.png'),
          })
        }
      }
      if (populated) {
        for (const [label, app] of [
          ['Browse files', 'Files'],
          ['Open Backup', 'Backup'],
        ]) {
          await page.goto('/')
          await quickActions.getByRole('link', { name: label }).click()
          await expect(page).toHaveURL(new RegExp('/apps/' + app.toLowerCase() + '$'))
          // Wait for the shell’s route focus before opening the compact application menu.
          await expect(page.getByRole('main')).toBeFocused()
          await closeApplication(page, app)
          await expect(quickActions).toBeVisible()
        }
      }
    }
  })
}
