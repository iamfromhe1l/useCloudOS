import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { ConnectedFamilySpace } from './ConnectedFamilySpace'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it('keeps the current folder isolated from late or denied searches and resets after revoke', async () => {
  const user = userEvent.setup()
  let revoked = false
  let release!: (value: Response) => void
  let old: AbortSignal | undefined
  const held = new Promise<Response>((resolve) => {
    release = resolve
  })
  const calls: string[] = []
  const folder = {
    name: 'Trips',
    id: 'opaque',
    owned: false,
    capabilities: { view: true, edit: false, share: false },
  }
  const page = (name: string, q?: string) =>
    Response.json({
      entries: [{ kind: 'file', name, path: name }],
      offset: 0,
      limit: 100,
      total: 1,
      q,
      sort: 'name',
    })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit) => {
      const url = new URL(input, 'https://fixture.test')
      calls.push(url.pathname)
      if (url.pathname.endsWith('/folders'))
        return Response.json({ myFolders: [], sharedWithMe: revoked ? [] : [folder] })
      const q = url.searchParams.get('q')
      if (q === 'old') {
        old = init.signal!
        return held
      }
      if (q === 'new') return page('new.txt', q)
      if (q === 'deny') {
        revoked = true
        return Response.json({}, { status: 403 })
      }
      return page('example.txt')
    }),
  )
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <ConnectedFamilySpace section="shared" />
    </QueryClientProvider>,
  )
  await user.click(await screen.findByRole('button', { name: 'Trips' }))
  await screen.findByText('example.txt')
  const input = screen.getByLabelText('Search this folder')
  await user.type(input, '../')
  expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled()
  expect(calls).toHaveLength(2)
  await user.clear(input)
  await user.type(input, 'old{Enter}')
  await waitFor(() => expect(old).toBeDefined())
  expect(screen.queryByText('example.txt')).toBeNull()
  await user.clear(input)
  await user.type(input, 'new{Enter}')
  await screen.findByText('new.txt')
  expect(old?.aborted).toBe(true)
  release(page('old.txt', 'old'))
  await user.clear(input)
  expect(screen.queryByText('old.txt')).toBeNull()
  await user.type(input, 'deny{Enter}')
  await screen.findByText('Folder contents unavailable')
  expect(screen.queryByText('new.txt')).toBeNull()
  expect(screen.queryByText('Trips')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Refresh folders' }))
  await screen.findByText('No folders shared with you')
  expect(calls.every((path) => path.startsWith('/api/apps/files/family/'))).toBe(true)
})
