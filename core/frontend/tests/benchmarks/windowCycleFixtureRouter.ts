import { readdir, readFile } from 'node:fs/promises'

import type { Page } from '@playwright/test'
import { parse } from 'yaml'

const GiB = 1024 ** 3
const note = 'Window-cycle benchmark synthetic note.'
const time = '2026-10-14T12:00:00Z'

export interface FixtureCounts {
  static: number
  fixture: number
  appAsset: number
}

export async function createWindowCycleFixtureRouter(baseURL: string) {
  const unexpected: string[] = []
  const counts: FixtureCounts = { static: 0, fixture: 0, appAsset: 0 }
  const apps = await Promise.all(
    ['files', 'backup'].map(async (id) => {
      const manifest = parse(
        await readFile(
          new URL('../../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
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
      '../../../../apps/' + manifest.metadata.id + '/frontend/dist/',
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
  const dist = new URL('../../dist/', import.meta.url)
  const staticPaths = new Set([
    '/',
    '/store',
    '/apps/files',
    '/apps/backup',
    '/index.html',
    ...(await readdir(new URL('assets/', dist))).map((name) => '/assets/' + name),
  ])
  const plan = { id: 'fixture-plan', name: 'Window-cycle fixture plan', source: 'pilot-note.txt' }
  const job = { kind: 'backup', status: 'succeeded', time, snapshot: 'fixture-snapshot' }
  const fixtureResponses: Record<string, unknown> = {
    '/api/v1/session': { id: 'fixture', username: 'window-cycle-fixture', role: 'user' },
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
      hostname: 'window-cycle-fixture',
      os: { name: 'Debian GNU/Linux', version: '13' },
      kernel: { release: 'fixture', architecture: 'x86_64' },
      uptime_seconds: 13_320,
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
    '/api/apps/files/entries': {
      entries: [
        {
          name: 'pilot-note.txt',
          path: 'pilot-note.txt',
          kind: 'file',
          size: note.length,
          modifiedAt: time,
        },
      ],
      total: 1,
      offset: 0,
      limit: 100,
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
  async function setup(page: Page) {
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:00Z'))
    await page.addInitScript(() => {
      if (!localStorage.getItem('usecloudos-theme-mode'))
        localStorage.setItem('usecloudos-theme-mode', 'dark')
      if (!localStorage.getItem('usecloudos-theme-seed'))
        localStorage.setItem('usecloudos-theme-seed', '#a7c957')
    })
    await page.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === baseURL && request.method() === 'GET') {
        const key = url.pathname + (url.pathname === '/api/apps/backup/state' ? url.search : '')
        if (Object.hasOwn(fixtureResponses, key)) {
          counts.fixture++
          return route.fulfill({ json: fixtureResponses[key] })
        }
        if (url.pathname === '/api/apps/files/content' && url.search === '?path=pilot-note.txt') {
          counts.fixture++
          return route.fulfill({ body: note, contentType: 'text/plain; charset=utf-8' })
        }
        const asset = appAssets.get(url.pathname)
        if (asset) {
          counts.appAsset++
          return route.fulfill({
            body: await readFile(asset),
            contentType: url.pathname.endsWith('.css') ? 'text/css' : 'text/javascript',
          })
        }
        if (staticPaths.has(url.pathname)) {
          counts.static++
          return route.continue()
        }
      }
      unexpected.push(
        url.origin === baseURL
          ? request.method() + ' ' + url.pathname + url.search
          : 'non-local request',
      )
      return route.abort()
    })
  }
  return { setup, counts, unexpected }
}
