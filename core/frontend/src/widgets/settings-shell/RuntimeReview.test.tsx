import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { applicationKeys, type InstalledApplication } from '@/entities/application'

import { RuntimeReview } from './RuntimeReview'
import { runtimeReview } from './runtimeRows'

const app = {
  manifest: {
    metadata: { id: 'files', version: '1.0.0', name: 'Files' },
    runtime: { type: 'container' },
  },
  status: 'running',
  updateSnapshot: 'a'.repeat(64),
  installedAt: '2026-12-01T00:00:00Z',
  packageBytes: 123,
  lastError: 'private details',
} as InstalledApplication

it('drops every ambiguous identity and unreadable snapshot, retaining independent rows', () => {
  const other = {
    ...app,
    manifest: { ...app.manifest, metadata: { ...app.manifest.metadata, id: 'other' } },
  }
  expect(runtimeReview([app, app, other])).toMatchObject({
    skipped: 2,
    rows: [{ id: 'other', bytes: 123 }],
  })
  expect(runtimeReview([{ ...app, updateSnapshot: '' }]).skipped).toBe(1)
})
it('separates revisions, publisher blocks and unsupported observations', () => {
  const [row] = runtimeReview([app]).rows
  expect(row.status).toBe('Running')
  const [changed] = runtimeReview([
    { ...app, updateSnapshot: 'b'.repeat(64), publisherRevoked: true },
  ]).rows
  expect(changed.key).not.toBe(row.key)
  expect(changed.status).toBe('Trust blocked')
  expect(runtimeReview([{ ...app, status: 'future', packageBytes: -1 }]).rows[0]).toMatchObject({
    status: 'Unknown',
    bytes: undefined,
    review: true,
  })
  expect(JSON.stringify(row)).not.toContain('private details')
})
afterEach(() => vi.unstubAllGlobals())
function setup(age = 0) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  })
  const data = { applications: [app], systemApplications: [] }
  client.setQueryData(applicationKeys.all, data, { updatedAt: Date.now() - age })
  const open = () =>
    render(
      <QueryClientProvider client={client}>
        <RuntimeReview />
      </QueryClientProvider>,
    )
  return { client, open, data }
}
it('marks expired evidence historical without starting a request', () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const { open } = setup(61000)
  open()
  expect(screen.getByText('Last · Running')).toBeVisible()
  expect(fetch).not.toHaveBeenCalled()
})
it.each([401, 403])(
  'drops rows and restores focus across %i then 503 and remount',
  async (status) => {
    const { open, client, data } = setup()
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({}, { status }))
        .mockResolvedValueOnce(Response.json({}, { status: 503 }))
        .mockResolvedValueOnce(Response.json(data)),
    )
    const view = open()
    const read = () =>
      act(async () => {
        await client
          .getQueryCache()
          .find({ queryKey: applicationKeys.all })!
          .fetch()
          .catch(() => undefined)
      })
    screen.getByRole('button', { name: /Review/ }).focus()
    await read()
    expect(await screen.findByText('Registry access denied')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Refresh' })).toHaveFocus()
    await read()
    view.unmount()
    open()
    expect(screen.queryByText('Files')).toBeNull()
    await read()
    expect(await screen.findByText('Files')).toBeVisible()
  },
)

it('distinguishes a confirmed empty list from an incomplete list', () => {
  const { client, open } = setup()
  client.setQueryData(applicationKeys.all, { applications: [] })
  const first = open()
  expect(screen.getByText('No installed apps.')).toBeVisible()
  first.unmount()
  client.setQueryData(applicationKeys.all, { applications: [app, app] })
  open()
  expect(screen.getByText(/Partial · 2/)).toBeVisible()
  expect(screen.queryByText('Files')).toBeNull()
  expect(screen.queryByText('No installed apps.')).toBeNull()
})
