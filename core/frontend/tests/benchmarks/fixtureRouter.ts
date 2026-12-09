import { readdir, readFile } from 'node:fs/promises'

import type { Page } from '@playwright/test'
import { parse } from 'yaml'

export async function createFixtureRouter(baseURL: string) {
  const unexpected: string[] = []
  const counts = { static: 0, fixture: 0 }
  const catalog = await Promise.all(
    ['containers', 'files'].map(async (id) => ({
      manifest: parse(
        await readFile(
          new URL('../../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
          'utf8',
        ),
      ),
      digest: 'fixture-' + id,
      trust: 'unsigned',
    })),
  )
  const dist = new URL('../../dist/', import.meta.url)
  const assets = await readdir(new URL('assets/', dist))
  const staticPaths = new Set([
    '/',
    '/store',
    '/index.html',
    ...assets.map((name) => '/assets/' + name),
  ])
  const fixtureResponses: Record<string, unknown> = {
    '/api/v1/session': { id: 'development', username: 'development', role: 'admin' },
    '/api/v1/apps': {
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
      applications: [],
    },
    '/api/v1/catalog': { applications: catalog, source: 'local' },
    '/api/v1/notifications': { notifications: [] },
    '/api/v1/system/info': {
      hostname: 'usecloud-dev',
      os: { name: 'Debian GNU/Linux', version: '13' },
      kernel: { release: '6.12.111+deb13-cloud-amd64', architecture: 'x86_64' },
      uptime_seconds: 13_320,
    },
    '/api/v1/system/resources': {
      cpu: { logical_cores: 4, usage_percent: 12.4 },
      memory: {
        total_bytes: 8 * 1024 ** 3,
        available_bytes: 5 * 1024 ** 3,
        used_bytes: 3 * 1024 ** 3,
        usage_percent: 37.5,
      },
    },
    '/api/v1/storage/filesystems': {
      filesystems: [
        {
          mount_point: '/',
          filesystem: 'ext4',
          total_bytes: 64 * 1024 ** 3,
          used_bytes: 18 * 1024 ** 3,
          available_bytes: 46 * 1024 ** 3,
          usage_percent: 28,
        },
        {
          mount_point: '/data',
          filesystem: 'ext4',
          total_bytes: 32 * 1024 ** 3,
          used_bytes: 2 * 1024 ** 3,
          available_bytes: 30 * 1024 ** 3,
          usage_percent: 6.25,
        },
      ],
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
    await page.route('**/*', (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === baseURL && request.method() === 'GET') {
        if (Object.hasOwn(fixtureResponses, url.pathname)) {
          counts.fixture++
          return route.fulfill({ json: fixtureResponses[url.pathname] })
        }
        if (staticPaths.has(url.pathname)) {
          counts.static++
          return route.continue()
        }
      }
      unexpected.push(
        url.origin === baseURL ? request.method() + ' ' + url.pathname : 'non-local request',
      )
      return route.abort()
    })
  }
  return { setup, counts, unexpected }
}
