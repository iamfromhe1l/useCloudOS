import { act, fireEvent, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import type { InstalledApplication } from '@/entities/application'
import { jsonResponse, renderPage } from '@/shared/test/render'

import { accessGroups } from './access'
import { AccessReview } from './AccessReview'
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
it('drops counts after 60s and removes focus from a stale manage action', () => {
  vi.useFakeTimers()
  renderPage(
    <AccessReview
      apps={[app]}
      received={Date.now()}
      busy={false}
      refresh={() => {}}
      manage={() => {}}
    />,
  )
  fireEvent.click(screen.getByText('Review access'))
  screen.getAllByText('Manage')[0]!.focus()
  act(() => vi.advanceTimersByTime(60000))
  expect(screen.getByText(/Access unconfirmed/)).toBeVisible()
  expect(screen.queryByText('Manage')).toBeNull()
  expect(screen.getByText('Refresh')).toHaveFocus()
})
it('resets on identity loss or replacement and never starts a read for filtering', async () => {
  const fetch = vi.fn(() => jsonResponse({ applications: [app], systemApplications: [] }))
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
  fireEvent.change(within(region).getByRole('combobox'), { target: { value: 'storage' } })
  expect(within(region).getAllByText('Manage')).toHaveLength(1)
  fireEvent.click(screen.getByText('Switch account'))
  expect(screen.queryByText('Manage')).toBeNull()
  fireEvent.click(screen.getByText('Review access'))
  fireEvent.click(screen.getByText('Sign out'))
  expect(screen.queryByRole('region', { name: 'App access' })).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(1)
})
it('withholds the report on partial registry envelopes', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => jsonResponse({ applications: [app], systemApplications: [], partial: true })),
  )
  renderPage(<InstalledApplications adminId="A" />)
  fireEvent.click(await screen.findByText('Review access'))
  expect(screen.getByText(/Access unconfirmed/)).toBeVisible()
  expect(screen.queryByText('Manage')).toBeNull()
})
