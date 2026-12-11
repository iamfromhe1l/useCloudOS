import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { HostContext } from '@usecloud/app-sdk'
import { AppContextProvider } from '@usecloud/app-sdk/react'
import { afterEach, expect, it, vi } from 'vitest'

import { formatBytes } from '@/entities/file-entry'

import { FileBrowser } from './FileBrowser'
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
function view(permissions: string[] = ['storage.shared.read', 'storage.shared.write']) {
  const host: HostContext = {
    version: 1,
    applicationId: 'files',
    route: '/',
    permissions,
    theme: { mode: 'dark' },
    styles: [],
    navigation: { open: vi.fn(), setRoute: vi.fn() },
    notifications: { push: vi.fn() },
    events: { subscribe: () => () => {} },
  }
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AppContextProvider context={host}>
        <FileBrowser portal={document.body} />
      </AppContextProvider>
    </QueryClientProvider>,
  )
}
it('formats binary bytes', () => {
  expect(formatBytes(1024)).toBe('1 KiB')
  expect(formatBytes(0)).toBe('0 B')
})
it('renders empty storage and disables write actions for read-only root', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.includes('/root')
              ? {
                  name: 'Shared storage',
                  writable: false,
                  availableBytes: 1024,
                  totalBytes: 2048,
                  maxUploadBytes: 4096,
                }
              : { entries: [], total: 0, offset: 0, limit: 100 },
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    ),
  )
  view()
  expect(await screen.findByText('No files here')).toBeVisible()
  expect(
    screen.getByText('Shared storage is read-only, so files cannot be added here.'),
  ).toBeVisible()
  expect(
    screen.queryByText(
      'Choose Upload files to save a document from your device in this folder, or create a folder first.',
    ),
  ).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'New folder' })).toBeDisabled()
})
it('marks empty storage unknown when the root fails and recovers on retry', async () => {
  let rootAvailable = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/root')) {
        if (!rootAvailable) {
          return new Response(
            JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'Storage is not available' } }),
            { status: 503 },
          )
        }
        return new Response(
          JSON.stringify({
            name: 'Shared storage',
            writable: true,
            availableBytes: 1024,
            totalBytes: 2048,
            maxUploadBytes: 4096,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({ entries: [], total: 0, offset: 0, limit: 100 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  // Writable grant: the empty listing must not be described as read-only while
  // the root is unavailable, and must offer retry instead of an upload call.
  view()
  expect(await screen.findByText('No files here')).toBeVisible()
  expect(
    screen.getByText(
      'Storage status is not available yet, so it is unclear whether files can be added here.',
    ),
  ).toBeVisible()
  expect(
    screen.queryByText('Shared storage is read-only, so files cannot be added here.'),
  ).not.toBeInTheDocument()
  expect(
    screen.queryByText(
      'Choose Upload files to save a document from your device in this folder, or create a folder first.',
    ),
  ).not.toBeInTheDocument()
  const retry = screen.getByRole('button', { name: 'Retry' })
  expect(retry).toBeVisible()
  rootAvailable = true
  fireEvent.click(retry)
  expect(
    await screen.findByText(
      'Choose Upload files to save a document from your device in this folder, or create a folder first.',
    ),
  ).toBeVisible()
  expect(
    screen.queryByText(
      'Storage status is not available yet, so it is unclear whether files can be added here.',
    ),
  ).not.toBeInTheDocument()
})
it('handles storage errors and permission revocation without a blank screen', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({ error: { code: 'PERMISSION_DENIED', message: 'Access denied' } }),
          { status: 403 },
        ),
    ),
  )
  view([])
  expect(screen.getByText(/Shared storage permission is required/)).toBeVisible()
})

it('copies only selected entries on the visible page and clears selection when searching', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }))
  const entries = Array.from(['Notes.txt', 'Photos', 'Budget.xlsx'], (name) => ({
    name,
    path: name,
    kind: name === 'Photos' ? 'directory' : 'file',
    size: 1024,
    modifiedAt: '2026-12-03T08:30:00Z',
  }))
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.includes('/root')
              ? {
                  name: 'Shared storage',
                  writable: false,
                  availableBytes: 1024,
                  totalBytes: 2048,
                  maxUploadBytes: 4096,
                }
              : { entries, total: 130, offset: 0, limit: 100 },
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    ),
  )
  view(['storage.shared.read'])
  await screen.findByRole('button', { name: 'Notes.txt' })
  fireEvent.click(screen.getByRole('button', { name: 'Select items' }))
  fireEvent.click(screen.getByRole('button', { name: 'Photos' }))
  fireEvent.click(screen.getByRole('button', { name: 'Notes.txt' }))
  expect(screen.getByRole('button', { name: 'Photos' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Copy 2 selected paths to clipboard' }))
  expect(await screen.findByText(/Copied 2 paths/)).toBeVisible()
  expect(writeText).toHaveBeenLastCalledWith('Notes.txt\nPhotos')
  fireEvent.click(screen.getByRole('button', { name: 'Select all 3 visible items' }))
  fireEvent.click(screen.getByRole('button', { name: 'Copy 3 selected paths to clipboard' }))
  expect(await screen.findByText(/Copied 3 paths/)).toBeVisible()
  expect(writeText).toHaveBeenLastCalledWith('Notes.txt\nPhotos\nBudget.xlsx')
  fireEvent.change(screen.getByRole('textbox', { name: 'Search this folder' }), {
    target: { value: 'Budget' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Search', exact: true }))
  expect(screen.queryByRole('region', { name: 'File selection' })).not.toBeInTheDocument()
  await screen.findByRole('button', { name: 'Budget.xlsx' })
  fireEvent.click(screen.getByRole('button', { name: 'Select items' }))
  expect(screen.getByRole('button', { name: 'Copy 0 selected paths to clipboard' })).toBeDisabled()
})

it('marks last known entries while another page is being read', async () => {
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const json = (data: unknown) =>
    new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/root'))
        return json({
          name: 'Shared storage',
          writable: true,
          availableBytes: 1024,
          totalBytes: 2048,
          maxUploadBytes: 4096,
        })
      const offset = Number(new URL(url, 'http://fixture.invalid').searchParams.get('offset') ?? 0)
      if (offset) await held
      const name = offset ? 'Later.txt' : 'First.txt'
      return json({
        entries: [{ name, path: name, kind: 'file', size: 4, modifiedAt: '2026-12-11T00:00:00Z' }],
        total: 101,
        offset,
        limit: 100,
      })
    }),
  )
  view()
  try {
    await screen.findByRole('button', { name: 'First.txt', exact: true })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(
      await screen.findByText(
        'Showing last known entries; the current folder contents are not confirmed.',
      ),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'First.txt', exact: true })).toBeVisible()
  } finally {
    release()
  }
  expect(await screen.findByRole('button', { name: 'Later.txt', exact: true })).toBeVisible()
  expect(
    screen.queryByText(
      'Showing last known entries; the current folder contents are not confirmed.',
    ),
  ).not.toBeInTheDocument()
})
