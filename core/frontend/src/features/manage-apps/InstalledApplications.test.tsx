import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AppManifest } from '@usecloud/manifest'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { type InstalledApplication } from '@/entities/application'
import { jsonResponse, renderPage } from '@/shared/test/render'

import { InstalledApplications } from './InstalledApplications'

afterEach(() => vi.unstubAllGlobals())

const ociManifest: AppManifest = {
  apiVersion: 'usecloud.io/v1',
  kind: 'App',
  metadata: {
    id: 'oci-fixture',
    name: 'OCI Fixture',
    version: '1.0.0',
    description: 'A synthetic OCI background application.',
    author: 'Fixture',
  },
  platform: { minVersion: '0.1.0', hostVersion: 1 },
  runtime: {
    type: 'container',
    image: 'fixture.invalid/app@sha256:' + 'a'.repeat(64),
    internalPort: 8080,
  },
  permissions: ['storage.app-data'],
  navigation: { desktop: true, dock: false, icon: 'apps', colorRole: 'tertiary' },
}
const nativeManifest: AppManifest = {
  ...ociManifest,
  metadata: { ...ociManifest.metadata, id: 'files', name: 'Files' },
  runtime: { type: 'native' },
  frontend: { type: 'web-component', entry: 'index.js', element: 'usecloud-files' },
}
const ociWithInterface: AppManifest = {
  ...ociManifest,
  frontend: { type: 'external', url: 'https://fixture.invalid' },
}

function installedApplication(
  manifest: AppManifest,
  overrides: Partial<InstalledApplication> = {},
): InstalledApplication {
  return {
    manifest,
    status: 'running',
    trust: 'verified',
    digest: 'reviewed-fixture',
    updateSnapshot: 'synthetic-installed-snapshot',
    grants: manifest.permissions,
    installedAt: '2026-10-14T00:00:00Z',
    updatedAt: '2026-10-14T00:00:00Z',
    ...overrides,
  }
}

function registryFetch(applications: InstalledApplication[]) {
  return vi.fn((input: RequestInfo | URL) => {
    const path = String(input)
    if (path.endsWith('/apps')) return jsonResponse({ applications, systemApplications: [] })
    throw new Error(`Unexpected request: ${path}`)
  })
}

describe('InstalledApplications', () => {
  it('omits Open for a headless container application and keeps lifecycle controls', async () => {
    vi.stubGlobal('fetch', registryFetch([installedApplication(ociManifest)]))
    renderPage(<InstalledApplications />)

    expect(await screen.findByRole('heading', { name: 'OCI Fixture' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restart' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Uninstall' })).toBeInTheDocument()
    expect(
      screen.getByText(/Application data is retained separately from the package/),
    ).toBeInTheDocument()
  })

  it('omits Open and shows the diagnostic for a failed container application', async () => {
    const diagnostic =
      'OCI image platform is incompatible with this engine; choose a matching image.'
    vi.stubGlobal(
      'fetch',
      registryFetch([
        installedApplication(ociManifest, { status: 'failed', lastError: diagnostic }),
      ]),
    )
    renderPage(<InstalledApplications />)

    expect(await screen.findByText(diagnostic)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Uninstall' })).toBeInTheDocument()
  })

  it('starts each removal dialog with the data-retention default and resets on dismissal', async () => {
    const fetch = registryFetch([installedApplication(ociManifest)])
    vi.stubGlobal('fetch', fetch)
    const user = userEvent.setup()
    renderPage(<InstalledApplications />)
    const uninstall = await screen.findByRole('button', { name: 'Uninstall' })

    for (const dismiss of ['Cancel', 'Escape'] as const) {
      await user.click(uninstall)
      const dialog = within(await screen.findByRole('dialog', { name: 'Remove OCI Fixture?' }))
      const checkbox = dialog.getByRole('checkbox', {
        name: /permanently delete application data/i,
      })
      expect(checkbox).not.toBeChecked()
      await user.click(checkbox)
      expect(checkbox).toBeChecked()
      if (dismiss === 'Cancel') await user.click(dialog.getByRole('button', { name: 'Cancel' }))
      else await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    }
    await user.click(uninstall)
    expect(await screen.findByRole('checkbox')).not.toBeChecked()
    await user.keyboard('{Escape}')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('refreshes the registry after a failed lifecycle action', async () => {
    const app = installedApplication(ociManifest)
    let status = 'running'
    const fetch = vi.fn((input: RequestInfo | URL) => {
      const path = String(input)
      if (path.endsWith('/apps'))
        return jsonResponse({ applications: [{ ...app, status }], systemApplications: [] })
      if (path.endsWith('/restart')) {
        status = 'failed'
        return jsonResponse({ error: { message: 'Application service unavailable' } }, 503)
      }
      throw new Error(`Unexpected request: ${path}`)
    })
    vi.stubGlobal('fetch', fetch)
    const user = userEvent.setup()
    renderPage(<InstalledApplications />)
    await user.click(await screen.findByRole('button', { name: 'Restart' }))
    expect(await screen.findByText('failed', { exact: true })).toBeInTheDocument()
    expect(await screen.findByText('Application service unavailable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
  })

  it('reports uncertainty when the registry cannot be refreshed after a lifecycle error', async () => {
    const app = installedApplication(ociManifest)
    let unavailable = false
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const path = String(input)
        if (path.endsWith('/apps'))
          return unavailable
            ? jsonResponse({ error: { message: 'Registry unavailable' } }, 503)
            : jsonResponse({ applications: [app], systemApplications: [] })
        if (path.endsWith('/restart')) {
          unavailable = true
          return jsonResponse({ error: { message: 'Application service unavailable' } }, 503)
        }
        throw new Error(`Unexpected request: ${path}`)
      }),
    )
    const user = userEvent.setup()
    renderPage(<InstalledApplications />)
    await user.click(await screen.findByRole('button', { name: 'Restart' }))
    expect(
      await screen.findByText(/Current application status could not be confirmed/),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
  })

  it('keeps Open for an ordinary application with an embedded interface', async () => {
    vi.stubGlobal('fetch', registryFetch([installedApplication(nativeManifest)]))
    renderPage(<InstalledApplications />)

    expect(await screen.findByRole('heading', { name: 'Files' })).toBeInTheDocument()
    const open = screen.getByRole('link', { name: 'Open' })
    expect(open).toHaveAttribute('href', '/apps/files')
  })

  it('keeps Open for a running container application that has an interface', async () => {
    vi.stubGlobal('fetch', registryFetch([installedApplication(ociWithInterface)]))
    renderPage(<InstalledApplications />)

    expect(await screen.findByRole('heading', { name: 'OCI Fixture' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open' })).toBeInTheDocument()
  })
})
