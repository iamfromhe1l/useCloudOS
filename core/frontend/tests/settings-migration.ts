import { readFile } from 'node:fs/promises'

import { expect, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { openShellApplication } from './compact-shell-fixture'
import { preparePage } from './helpers'
import { registerRecoveryTests } from './settings-recovery'

type Evidence = (page: Page, project: string, theme: string, state: string) => Promise<void>

const systemApplications = [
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
]

async function registryFixture(page: Page, empty = false) {
  const applications = empty
    ? []
    : await Promise.all(
        ['files', 'backup'].map(async (id) => ({
          manifest: parse(
            await readFile(
              new URL(`../../../apps/${id}/manifest/manifest.yaml`, import.meta.url),
              'utf8',
            ),
          ),
          status: 'running',
          trust: 'verified',
          digest: 'synthetic-private-digest',
          grants: ['synthetic-private-grant'],
          installedAt: '2026-10-14T00:00:00Z',
          updatedAt: '2026-10-14T00:00:00Z',
          lastError: 'synthetic-private-error',
        })),
      )
  let reads = 0
  await page.route('**/api/v1/apps', (route) => {
    expect(route.request().method()).toBe('GET')
    reads++
    return route.fulfill({ json: { applications, systemApplications } })
  })
  return {
    reads: () => reads,
    inventory: applications.map(({ manifest }) => ({
      id: manifest.metadata.id,
      name: manifest.metadata.name,
      version: manifest.metadata.version,
    })),
  }
}

export function registerMigrationTests(evidence: Evidence) {
  registerRecoveryTests(evidence, systemApplications)
  for (const theme of ['light', 'dark']) {
    test(`Settings migration checklist and inventory ${theme}`, async ({ page }, info) => {
      await preparePage(page, theme)
      const { reads, inventory } = await registryFixture(page)
      const unexpected: string[] = []
      page.on('request', (request) => {
        if (request.url().includes('/api/') && request.method() !== 'GET')
          unexpected.push(request.method())
      })
      await page.goto('/')
      await openShellApplication(page, 'Settings')
      const nav = page.getByRole('tablist', { name: 'Settings sections' })
      await nav.getByRole('tab', { name: 'Apps', exact: true }).click()
      const pane = page.getByRole('tabpanel')
      const entry = pane.getByRole('link', { name: 'Prepare migration checklist' })
      await expect(pane.getByRole('heading', { name: 'Files', exact: true })).toBeVisible()
      await entry.scrollIntoViewIfNeeded()
      await evidence(page, info.project.name, theme, 'migration-entry')
      await nav.getByRole('tab', { name: 'Apps', exact: true }).focus()
      for (let i = 0; i < 8 && !(await entry.evaluate((el) => document.activeElement === el)); i++)
        await page.keyboard.press('Tab')
      await expect(entry).toBeFocused()
      const before = reads()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/section=apps&view=migration$/)
      const heading = pane.getByRole('heading', { name: 'Moving to a new server', exact: true })
      await expect(heading).toBeFocused()
      await expect(pane.getByRole('link', { name: 'Back to Apps' })).toBeInViewport({ ratio: 1 })
      const list = pane.getByRole('list', { name: 'Installed applications for migration' })
      await expect(list.getByRole('listitem')).toHaveCount(2)
      await expect(list.getByText('Files', { exact: true })).toBeVisible()
      await expect(list.getByText('Backup', { exact: true })).toBeVisible()
      await expect(pane.getByRole('button', { name: 'Uninstall' })).toHaveCount(0)
      const download = pane.getByRole('button', { name: 'Download application inventory' })
      await expect(download).toBeEnabled()
      await evidence(page, info.project.name, theme, 'migration-inventory')
      await page.keyboard.press('Tab')
      await expect(download).toBeFocused()
      await expect(download).toBeInViewport({ ratio: 1 })
      const pending = page.waitForEvent('download')
      await page.keyboard.press('Enter')
      const file = await pending
      expect(file.suggestedFilename()).toBe('usecloudos-app-inventory.json')
      const contents = await readFile(await file.path(), 'utf8')
      expect(JSON.parse(contents)).toEqual({
        applications: inventory,
      })
      expect(contents).not.toContain('synthetic-private')
      await expect(download).toBeFocused()
      await expect(pane.getByText(/Inventory download requested/)).toBeVisible()
      const verify = pane.getByRole('heading', { name: 'Verify the new server', exact: true })
      await verify.scrollIntoViewIfNeeded()
      await expect(verify).toBeInViewport()
      await evidence(page, info.project.name, theme, 'migration-checklist')
      expect(reads()).toBe(before)
      expect(unexpected).toEqual([])
      const back = pane.getByRole('link', { name: 'Back to Apps' })
      await page.keyboard.press('Shift+Tab')
      await expect(back).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/section=apps$/)
      await expect(entry).toBeFocused()
      await expect(pane.getByRole('heading', { name: 'Files', exact: true })).toBeVisible()
    })

    test(`Settings migration confirmed empty inventory ${theme}`, async ({ page }, info) => {
      await preparePage(page, theme)
      await registryFixture(page, true)
      await page.goto('/settings?section=apps&view=migration')
      const pane = page.getByRole('tabpanel')
      await expect(pane.getByText('No installed optional applications')).toBeVisible()
      await expect(
        pane.getByRole('button', { name: 'Download application inventory' }),
      ).toBeDisabled()
      await expect(
        pane.getByRole('heading', { name: 'Protect your files', exact: true }),
      ).toBeVisible()
      await evidence(page, info.project.name, theme, 'migration-empty')
    })
  }
  test('Settings migration retains keyboard focus during registry refresh', async ({
    page,
  }, info) => {
    await preparePage(page, 'light')
    await registryFixture(page)
    let outcome: 'ready' | 'held' | 'failed' = 'ready'
    let release!: () => void
    const hold = new Promise<void>((resolve) => {
      release = resolve
    })
    let failures = 0
    await page.route('**/api/v1/apps', async (route) => {
      if (outcome === 'ready') return route.fallback()
      if (outcome === 'held') await hold
      failures++
      return route.fulfill({
        status: 503,
        json: { error: { message: 'Synthetic registry unavailable' } },
      })
    })
    const downloads: string[] = []
    page.on('download', (file) => downloads.push(file.suggestedFilename()))
    await page.goto('/settings?section=apps&view=migration')
    const pane = page.getByRole('tabpanel')
    const download = pane.getByRole('button', { name: 'Download application inventory' })
    const back = pane.getByRole('link', { name: 'Back to Apps' })
    await expect(download).toBeEnabled()
    await back.focus()
    await page.keyboard.press('Tab')
    await expect(download).toBeFocused()
    await expect(pane.getByText(/App names and IDs may be sensitive/)).toBeVisible()
    outcome = 'held'
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    try {
      await expect(pane.getByText('Last known inventory')).toBeVisible()
      await expect(download).toBeDisabled()
      await expect(download).toBeFocused()
      await expect(download).toBeInViewport({ ratio: 1 })
      expect(await download.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid')
      await page.keyboard.press('Enter')
      await expect(download).toBeFocused()
      expect(downloads).toEqual([])
      await evidence(page, info.project.name, 'light', 'migration-refresh')
    } finally {
      outcome = 'failed'
      release()
    }
    await expect.poll(() => failures).toBeGreaterThanOrEqual(2)
    await expect(download).toBeDisabled()
    await expect(download).toBeFocused()
    await expect(download).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Space')
    expect(downloads).toEqual([])
    await page.keyboard.press('Shift+Tab')
    await expect(back).toBeFocused()
    outcome = 'ready'
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:20Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(download).toBeEnabled()
    await expect(back).toBeFocused()
    expect(downloads).toEqual([])
    await page.keyboard.press('Tab')
    await expect(download).toBeFocused()
    const pending = page.waitForEvent('download')
    await page.keyboard.press('Enter')
    expect((await pending).suggestedFilename()).toBe('usecloudos-app-inventory.json')
  })
}
