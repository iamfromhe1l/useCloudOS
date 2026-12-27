import { readFile } from 'node:fs/promises'

import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

export function registerRecoveryTests(
  evidence: (page: Page, project: string, theme: string, state: string) => Promise<void>,
  systemApplications: unknown[],
) {
  test('Settings recovery keeps a denied inventory hidden across retry and reopening', async ({
    page,
  }, info) => {
    await preparePage(page, 'dark')
    let outcome = 'ready'
    let errors = 0
    const app = {
      manifest: {
        metadata: { id: 'journal', name: 'Journal', version: '3.2.1' },
        runtime: { type: 'native' },
        permissions: ['storage.app-data'],
        navigation: { icon: 'apps', colorRole: 'primary' },
      },
      grants: [],
      status: 'running',
      trust: 'verified',
    }
    await page.route('**/api/v1/apps', (route) => {
      expect(route.request().method()).toBe('GET')
      if (outcome === 'failed')
        return route.fulfill({ status: ++errors === 1 ? 403 : 503, json: {} })
      return route.fulfill({ json: { systemApplications, applications: [app] } })
    })
    await page.goto('/settings?section=apps&view=migration')
    const pane = page.getByRole('tabpanel')
    const download = pane.getByRole('button', { name: 'Download application inventory' })
    await expect(pane.getByText('Journal', { exact: true })).toBeVisible()
    outcome = 'failed'
    const refresh = async (second: number) => {
      await page.clock.setFixedTime(new Date(Date.UTC(2026, 9, 14, 20, 43, second)))
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    }
    await refresh(10)
    const hidden = async () => {
      await expect(pane.getByText(/Registry access denied/)).toBeVisible()
      await expect(pane.getByText(/Journal|journal|3\.2\.1|App data declared/)).toHaveCount(0)
      await expect(download).toBeDisabled()
    }
    await hidden()
    await expect.poll(() => errors).toBeGreaterThanOrEqual(2)
    await page.getByRole('tab', { name: 'Appearance', exact: true }).click()
    await expect(download).toHaveCount(0)
    await page.goBack()
    await hidden()
    await evidence(page, info.project.name, 'dark', 'recovery-denial')
    outcome = 'ready'
    await refresh(20)
    await expect(download).toBeEnabled()
    await expect(pane.getByText('Journal', { exact: true })).toBeVisible()
    await expect(pane.getByText('App data declared')).toBeVisible()
  })
  for (const theme of ['dark', 'light']) {
    test('Settings recovery declarations ' + theme, async ({ page }, info) => {
      await preparePage(page, theme)
      const applications = [
        ['journal', 'Journal', 'container', ['storage.app-data']],
        ['notes', 'Notes', 'native', ['storage.shared.read']],
        ['agenda', 'Agenda', 'external', undefined],
      ].map(([id, name, type, permissions]) => ({
        status: 'running',
        trust: 'verified',
        publisherRevoked: id === 'journal',
        manifest: {
          metadata: { name, id, version: '1.0.0' },
          runtime: { type },
          permissions,
          navigation: { icon: 'apps', colorRole: 'primary' },
        },
        grants: [],
      }))
      const calls: string[] = []
      await page.route('**/api/v1/apps', (route) => {
        calls.push(route.request().method())
        return route.fulfill({ json: { applications, systemApplications } })
      })
      await page.goto('/settings?section=apps&view=migration')
      const pane = page.getByRole('tabpanel')
      const button = (name: RegExp) => pane.getByRole('button', { name })
      const list = pane.getByRole('list', { name: 'Installed applications for migration' })
      await expect(list.getByRole('listitem')).toHaveCount(3)
      const initial = calls.length
      await expect(list.getByText('Declaration unknown')).toBeVisible()
      await expect(list.getByText('Shared access requested')).toBeVisible()
      await expect(pane.getByText('Backup unverified')).toBeVisible()
      await pane.getByRole('link', { name: 'Back to Apps' }).focus()
      for (const name of [/Download application/, /Recovery steps/, /^All/, /^App data/]) {
        await page.keyboard.press('Tab')
        await expect(button(name)).toBeFocused()
      }
      await page.keyboard.press('Space')
      await expect(list.getByRole('listitem')).toHaveCount(1)
      await expect(list.getByText('Publisher revoked')).toBeVisible()
      await expect(list.getByText('Container')).toBeVisible()
      await expect(list.getByText('App data declared')).toBeVisible()
      await list.scrollIntoViewIfNeeded()
      await evidence(page, info.project.name, theme, 'recovery-filter')
      const download = page.waitForEvent('download')
      await button(/Download application/).click()
      expect(JSON.parse(await readFile(await (await download).path(), 'utf8'))).toEqual({
        applications: applications.map((app) => app.manifest.metadata),
      })
      await button(/^Shared/).click()
      await expect(list.getByText('Notes', { exact: true })).toBeVisible()
      await button(/^Unknown/).click()
      await expect(list.getByText('Agenda', { exact: true })).toBeVisible()
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
      // Wait for SettingsShell’s rem-based ResizeObserver before using the reflowed controls.
      if (info.project.name === 'desktop')
        await expect(page.getByRole('tablist', { name: 'Settings sections' })).toHaveAttribute(
          'aria-orientation',
          'horizontal',
        )
      await button(/Recovery steps/).scrollIntoViewIfNeeded()
      await expect(button(/Recovery steps/)).toBeInViewport()
      await button(/Recovery steps/).press('Enter')
      const step = pane.getByRole('heading', { name: 'Protect your files' })
      await expect(step).toBeFocused()
      await expect(step).toBeInViewport()
      expect(await pane.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await evidence(page, info.project.name, theme, 'recovery-text-200')
      expect(calls).toEqual(Array(initial).fill('GET'))
    })
  }
}
