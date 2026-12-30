import { act, fireEvent, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import type { InstalledApplication } from '@/entities/application'
import { jsonResponse, renderPage } from '@/shared/test/render'

import { accessGroups } from './access'
import { AccessReview } from './AccessReview'
import { ApplicationPermissions } from './ApplicationPermissions'
import { InstalledApplications } from './InstalledApplications'

const read = 'storage.shared.read'
const app = {
  manifest: {
    metadata: { id: 'backup', name: 'Backup', version: '1.0.0' },
    permissions: [read, 'background.run'],
    navigation: { icon: 'apps', colorRole: 'primary' },
    runtime: { type: 'native' },
  },
  grants: [read],
  effectivePermissions: [read],
  trust: 'verified',
  status: 'running',
  updateSnapshot: 'b'.repeat(64),
} as InstalledApplication
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('separates requested, granted and blocked without inferring runtime', () => {
  const revoked = {
    ...app,
    manifest: { ...app.manifest, metadata: { ...app.manifest.metadata, id: 'other' } },
    publisherRevoked: true,
    trust: 'signed' as const,
    status: 'failed',
  }
  const groups = accessGroups([app, revoked])!
  expect(groups.find((g) => g.key === read)?.rows).toEqual([
    { id: 'backup', name: 'Backup', granted: true, blocked: false },
    { id: 'other', name: 'Backup', granted: true, blocked: true },
  ])
  expect(groups.find((g) => g.key === 'background.run')?.rows.every((r) => !r.granted)).toBe(true)
  expect(accessGroups([])).toEqual([])
})
it.each([
  { grants: undefined },
  { effectivePermissions: undefined },
  { effectivePermissions: [] },
  { effectivePermissions: [read, read] },
  { grants: ['network.lan'], effectivePermissions: ['network.lan'] },
  { publisherRevoked: null },
  { status: 'maybe' },
  { trust: 'maybe' },
  { updateSnapshot: '' },
  { manifest: { ...app.manifest, permissions: ['__proto__'] } },
  { manifest: { ...app.manifest, permissions: [read, read] } },
  {
    manifest: { ...app.manifest, permissions: ['storage.shared.write'] },
    grants: [],
    effectivePermissions: [],
  },
])('rejects inconsistent row %# without partial output', (patch) => {
  const valid = {
    ...app,
    manifest: { ...app.manifest, metadata: { ...app.manifest.metadata, id: 'other' } },
  }
  expect(accessGroups([valid, { ...app, ...patch } as InstalledApplication])).toBeUndefined()
})
it('rejects duplicate identities', () => expect(accessGroups([app, app])).toBeUndefined())
it('drops counts after 60s and removes focus from a stale manage action', async () => {
  vi.useFakeTimers()
  const apps = [app]
  const received = Date.now()
  vi.stubGlobal(
    'fetch',
    vi.fn(() => jsonResponse({ id: 'A', role: 'admin' })),
  )
  renderPage(
    <AccessReview
      apps={apps}
      adminId="A"
      received={received}
      busy={false}
      read={async () => ({ apps, received })}
      manage={() => {}}
    />,
  )
  await act(async () => {
    fireEvent.click(screen.getByText('Review access'))
  })
  screen.getAllByText('Manage')[0]!.focus()
  act(() => vi.advanceTimersByTime(60000))
  expect(screen.getByText(/Access unconfirmed/)).toBeVisible()
  expect(screen.queryByText('Manage')).toBeNull()
  expect(screen.getByText('Refresh')).toHaveFocus()
})
it('resets on identity loss or replacement and never starts a read for filtering', async () => {
  const fetch = vi.fn((url: string) =>
    url.endsWith('/session')
      ? jsonResponse({ id: 'A', role: 'admin' })
      : jsonResponse({ applications: [app], systemApplications: [] }),
  )
  vi.stubGlobal('fetch', fetch)
  function Session() {
    const [id, setId] = useState<string | undefined>('A')
    return (
      <>
        <button onClick={() => setId('B')}>Switch account</button>
        <button onClick={() => setId(undefined)}>Sign out</button>
        <InstalledApplications adminId={id} />
      </>
    )
  }
  renderPage(<Session />)
  fireEvent.click(await screen.findByText('Review access'))
  const region = screen.getByRole('region', { name: 'App access' })
  fireEvent.change(await within(region).findByRole('combobox'), { target: { value: 'storage' } })
  expect(within(region).getAllByText('Manage')).toHaveLength(1)
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/apps',
    '/api/v1/session',
    '/api/v1/apps',
    '/api/v1/session',
  ])
  expect(fetch).toHaveBeenNthCalledWith(
    2,
    '/api/v1/session',
    expect.objectContaining({ cache: 'no-store' }),
  )
  expect(fetch).toHaveBeenNthCalledWith(
    4,
    '/api/v1/session',
    expect.objectContaining({ cache: 'no-store' }),
  )
  fireEvent.click(screen.getByText('Switch account'))
  expect(screen.queryByText('Manage')).toBeNull()
  fireEvent.click(screen.getByText('Review access'))
  fireEvent.click(screen.getByText('Sign out'))
  expect(screen.queryByRole('region', { name: 'App access' })).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(5)
})
it('withholds the report on partial registry envelopes', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url.endsWith('/session')
        ? jsonResponse({ id: 'A', role: 'admin' })
        : jsonResponse({ applications: [app], systemApplications: [], partial: true }),
    ),
  )
  renderPage(<InstalledApplications adminId="A" />)
  fireEvent.click(await screen.findByText('Review access'))
  expect(await screen.findByText(/Access unconfirmed/)).toBeVisible()
  expect(screen.queryByText('Manage')).toBeNull()
})

const write = 'storage.shared.write'
const writeOnly = {
  ...app,
  manifest: { ...app.manifest, permissions: [read, write] },
  grants: [write],
  effectivePermissions: [write],
} as InstalledApplication

it('withholds an inconsistent report but leaves the saved write grant revocable', () => {
  expect(accessGroups([writeOnly])).toBeUndefined()
  renderPage(<ApplicationPermissions app={writeOnly} />)
  const [readSwitch, writeSwitch] = screen.getAllByRole('switch')
  expect(readSwitch).not.toBeChecked()
  expect(writeSwitch).toBeChecked()
})

it.each([
  { grants: [write, write] },
  { grants: ['unknown'] },
  { grants: ['network.lan'] },
  { grants: null },
])('hides switches for malformed grants %#', ({ grants }) => {
  renderPage(<ApplicationPermissions app={{ ...writeOnly, grants } as InstalledApplication} />)
  expect(screen.getByText('Permission data unavailable.')).toBeVisible()
  expect(screen.queryByRole('switch')).toBeNull()
})

it('allows revocation when the manifest itself only requests write', () => {
  const installed = {
    ...writeOnly,
    manifest: { ...writeOnly.manifest, permissions: [write] },
  } as InstalledApplication
  expect(accessGroups([installed])).toBeUndefined()
  renderPage(<ApplicationPermissions app={installed} />)
  expect(screen.getByRole('switch')).toBeChecked()
})
