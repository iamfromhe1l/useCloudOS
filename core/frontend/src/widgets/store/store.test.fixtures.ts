import { type AppManifest, MANIFEST_API_VERSION, type PackageMetadata } from '@usecloud/manifest'
import { vi } from 'vitest'

import { jsonResponse } from '@/shared/test/render'

const manifest = (id: string, name: string): AppManifest => ({
  apiVersion: MANIFEST_API_VERSION,
  kind: 'App',
  metadata: { id, name, description: `${name} for your cloud`, author: 'Acme', version: '1.0.0' },
  platform: { minVersion: '0.1.0', hostVersion: 1 },
  runtime: { type: 'native' },
  navigation: { icon: 'apps', colorRole: 'primary', dock: true, desktop: true },
  permissions: [],
})

export const entry = (id: string, name: string): PackageMetadata => ({
  manifest: manifest(id, name),
  digest: `digest-${id}`,
  trust: 'unsigned',
})

export const installedEntry = (id: string, name: string) => ({
  manifest: manifest(id, name),
  status: 'running',
  trust: 'unsigned',
  digest: `digest-${id}`,
  updateSnapshot: '',
  grants: [],
  installedAt: '2026-10-14T00:00:00Z',
  updatedAt: '2026-10-14T00:00:00Z',
})

export function storeFetch(
  options: {
    catalog?: ReturnType<typeof entry>[]
    installed?: ReturnType<typeof installedEntry>[]
  } = {},
) {
  const { catalog = [entry('containers', 'Containers'), entry('files', 'Files')], installed = [] } =
    options
  return vi.fn((input: RequestInfo | URL) => {
    const path = String(input)
    if (path.endsWith('/api/v1/catalog'))
      return jsonResponse({ applications: catalog, source: 'local' })
    if (path.endsWith('/api/v1/apps'))
      return jsonResponse({ applications: installed, systemApplications: [] })
    throw new Error(`Unexpected request: ${path}`)
  })
}

export function refreshFetch(options: {
  installed?: ReturnType<typeof installedEntry>[]
  mode: { current: 'ok' | 'fail' | 'hold' }
  hold?: { release?: (response: Response) => void }
}) {
  const { installed = [], mode, hold } = options
  return vi.fn((input: RequestInfo | URL) => {
    const path = String(input)
    if (path.endsWith('/api/v1/catalog')) {
      if (mode.current === 'hold') {
        return new Promise<Response>((resolve) => {
          if (hold) hold.release = resolve
        })
      }
      if (mode.current === 'fail') return jsonResponse({ error: { message: 'unavailable' } }, 503)
      return jsonResponse({
        applications: [entry('containers', 'Containers'), entry('files', 'Files')],
        source: 'local',
      })
    }
    if (path.endsWith('/api/v1/apps'))
      return jsonResponse({ applications: installed, systemApplications: [] })
    throw new Error(`Unexpected request: ${path}`)
  })
}

export const counter = () => document.querySelector('[data-catalog-count]')
