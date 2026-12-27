import { readdir, readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { isCompact, openCompactLauncher } from '../tests/compact-shell-fixture'
import { observeRestore } from './household-restore-observation'
import { fixtureEntries, note, notePath, observeFiles } from './household-walkthrough-files'
import { observeCompactStoreOrder } from './household-walkthrough-store'

const time = '2026-10-14T12:00:00Z'
const GiB = 1024 ** 3

for (const theme of ['light', 'dark']) {
  test('household read-only walkthrough · ' + theme, async ({ page, baseURL }, info) => {
    const unexpected: string[] = []
    const apps = await Promise.all(
      ['files', 'backup'].map(async (id) => {
        const manifest = parse(
          await readFile(
            new URL('../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
            'utf8',
          ),
        )
        return {
          manifest,
          digest: 'fixture-' + id,
          trust: 'verified',
          status: 'running',
          grants: manifest.permissions,
          effectivePermissions: ['storage.shared.read'],
          publisherName: 'Fixture publisher',
          signature: { publisherName: 'Fixture publisher', keyId: 'fixture-key' },
        }
      }),
    )
    const appAssets = new Map<string, URL>()
    for (const { manifest } of apps) {
      const dir = new URL(
        '../../../apps/' + manifest.metadata.id + '/frontend/dist/',
        import.meta.url,
      )
      for (const name of await readdir(dir)) {
        appAssets.set(
          '/app-assets/' +
            manifest.metadata.id +
            '/' +
            manifest.metadata.version +
            '/frontend/' +
            name,
          new URL(name, dir),
        )
      }
    }
    const staticPaths = new Set([
      '/',
      '/store',
      '/apps/files',
      '/apps/backup',
      '/index.html',
      ...(await readdir(new URL('../dist/assets/', import.meta.url))).map(
        (name) => '/assets/' + name,
      ),
    ])
    const job = { kind: 'backup', status: 'succeeded', time, snapshot: 'fixture-snapshot' }
    const plan = { id: 'fixture-plan', name: 'Household fixture plan', source: notePath }
    const fixture: Record<string, unknown> = {
      '/api/v1/session': { id: 'fixture', username: 'household-fixture', role: 'user' },
      '/api/v1/apps': {
        applications: apps,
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
      '/api/v1/catalog': { applications: apps, source: 'local' },
      '/api/v1/notifications': { notifications: [] },
      '/api/v1/system/info': {
        hostname: 'fixture',
        os: { name: 'Debian GNU/Linux', version: '13' },
        kernel: { release: 'fixture', architecture: 'x86_64' },
        uptime_seconds: 13320,
      },
      '/api/v1/system/resources': {
        cpu: { logical_cores: 4, usage_percent: 12.4 },
        memory: {
          total_bytes: 8 * GiB,
          available_bytes: 5 * GiB,
          used_bytes: 3 * GiB,
          usage_percent: 37.5,
        },
      },
      '/api/v1/storage/filesystems': {
        filesystems: [
          {
            mount_point: '/data',
            filesystem: 'ext4',
            total_bytes: 32 * GiB,
            used_bytes: 2 * GiB,
            available_bytes: 30 * GiB,
            usage_percent: 6.25,
          },
        ],
      },
      '/api/apps/files/root': {
        name: 'Shared storage',
        writable: false,
        totalBytes: 32 * GiB,
        availableBytes: 30 * GiB,
        maxUploadBytes: 2 * GiB,
      },
      '/api/apps/backup/state?plans=1': { plans: [plan], mediaConfigured: false },
      '/api/apps/backup/state?plan=fixture-plan': {
        ...plan,
        sourceKind: 'file',
        destination: 'local',
        jobs: [job],
        latestOperation: { kind: 'backup', status: 'succeeded' },
        trials: [],
      },
    }
    const downloads: string[] = []
    page.on('download', (download) => downloads.push(download.suggestedFilename()))
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:00Z'))
    await page.addInitScript((mode) => {
      localStorage.setItem('usecloudos-theme-mode', mode)
      localStorage.setItem('usecloudos-theme-seed', '#a7c957')
    }, theme)
    await page.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === baseURL && request.method() === 'GET') {
        const key = url.pathname + (url.pathname === '/api/apps/backup/state' ? url.search : '')
        if (Object.hasOwn(fixture, key)) return route.fulfill({ json: fixture[key] })
        if (url.pathname === '/api/apps/files/entries') {
          const entries = fixtureEntries(url.searchParams.get('path') ?? '', time)
          if (entries) return route.fulfill({ json: entries })
        }
        if (url.pathname === '/api/apps/files/content' && url.searchParams.get('path') === notePath)
          return route.fulfill({ body: note, contentType: 'text/plain; charset=utf-8' })
        const asset = appAssets.get(url.pathname)
        if (asset)
          return route.fulfill({
            body: await readFile(asset),
            contentType: url.pathname.endsWith('.css') ? 'text/css' : 'text/javascript',
          })
        if (staticPaths.has(url.pathname)) return route.continue()
      }
      unexpected.push(
        url.origin === baseURL
          ? request.method() + ' ' + url.pathname + url.search
          : 'non-local request',
      )
      return route.abort()
    })
    const capture = async (name: string) => {
      await page.screenshot({
        path: info.outputPath(name + '.png'),
        fullPage: true,
        animations: 'disabled',
      })
      expect(unexpected).toEqual([])
    }
    await page.goto('/')
    const desktop = page.getByRole('navigation', { name: 'Desktop applications' })
    await expect(desktop.getByRole('link', { name: 'Files' })).toBeVisible()
    await expect(desktop.getByRole('link', { name: 'Backup' })).toBeVisible()
    await expect(page.getByText('30 GB available', { exact: true })).toBeVisible()
    await capture('01-home')
    if (isCompact(page)) {
      const launcher = await openCompactLauncher(page)
      await launcher.getByRole('menuitem', { name: 'Store', exact: true }).click()
    } else {
      await page
        .getByRole('navigation', { name: 'Primary navigation' })
        .getByRole('link', { name: 'Store' })
        .click()
    }
    await expect(page).toHaveURL(/\/store$/)
    await page.getByRole('textbox', { name: 'Search applications' }).fill('Files')
    await page.locator('[data-catalog-app="files"]').getByRole('button', { name: /Files/i }).click()
    await expect(page.getByText('Publisher and package trust', { exact: true })).toBeVisible()
    await expect(page.getByText('Requested access', { exact: true })).toBeVisible()
    await expect(page.getByText(/not your current grants/)).toBeVisible()
    await observeCompactStoreOrder(page)
    await capture('02-store')
    await page.getByText(/not your current grants/).scrollIntoViewIfNeeded()
    await capture('02b-requested-access')
    await page.getByRole('link', { name: 'Open', exact: true }).click()
    await observeFiles(page, capture)
    await desktop.getByRole('link', { name: 'Backup' }).click()
    await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
    const confirmed = page.getByText('Last confirmed backup', { exact: true })
    await expect(confirmed).toBeVisible()
    const confirmedTime = confirmed.locator('..').locator('time')
    await expect(confirmedTime).toHaveAttribute('datetime', new Date(time).toISOString())
    await expect(confirmedTime).toHaveText(/^Oct 14, 2026\s*12:00 PM$/)
    const testedRestore = page.getByText('Tested restore', { exact: true })
    await expect(testedRestore).toBeVisible()
    await expect(
      testedRestore.locator('..').getByText('Not verified yet', { exact: true }),
    ).toBeVisible()
    await expect(page.getByText('Never checked', { exact: true })).toBeVisible()
    await capture('04-backup')
    await page
      .getByRole('navigation', { name: 'Backup sections' })
      .getByRole('button', { name: 'Activity' })
      .click()
    const history = page.getByRole('list', { name: 'Recorded history' })
    await expect(history).toBeVisible()
    const entry = history
      .getByRole('listitem')
      .filter({ has: page.getByText('Manual backup', { exact: true }) })
    await expect(entry).toHaveCount(1)
    await expect(entry.getByText(/^Succeeded$/i)).toBeVisible()
    await expect(entry.locator('time')).toHaveAttribute('datetime', time)
    await expect(page.getByText(/does not by itself confirm a tested restore/)).toBeVisible()
    await capture('05-activity')
    await observeRestore(page, capture, time, notePath)
    expect(unexpected).toEqual([])
    expect(downloads).toEqual([])
  })
}
