import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { StorageComparison } from './StorageComparison'
import { StorageSettings } from './StorageSettings'

const body = (used = 1) => ({
  filesystems: [
    {
      mount_point: '/',
      filesystem: 'ext4',
      used_bytes: used,
      total_bytes: 100,
      available_bytes: 20,
      usage_percent: used,
    },
  ],
})
const button = (name: string) => screen.getByRole('button', { name })
afterEach(() => {
  vi.unstubAllGlobals()
})

it('discards cancelled results even if transport finishes after another pair', async () => {
  const user = userEvent.setup()
  let release!: (r: Response) => void
  const held = new Promise<Response>((done) => {
    release = done
  })
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(await jsonResponse(body()))
    .mockReturnValueOnce(held)
    .mockResolvedValueOnce(await jsonResponse(body(3)))
  vi.stubGlobal('fetch', fetch)
  renderPage(<StorageComparison />)
  expect(fetch).not.toHaveBeenCalled()
  await user.click(button('Save first reading'))
  await user.click(button('Compare now'))
  await user.click(button('Cancel'))
  expect(fetch.mock.calls[1]![1].signal.aborted).toBe(true)
  await user.click(button('Compare now'))
  await act(async () => release(await jsonResponse(body(8))))
  expect(screen.getByText('+2 B')).toBeVisible()
  expect(fetch).toHaveBeenCalledTimes(3)
  for (const call of fetch.mock.calls)
    expect(call).toEqual([
      '/api/v1/storage/filesystems',
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: expect.any(AbortSignal),
      },
    ])
  await user.click(button('Start over'))
  expect(button('Save first reading')).toHaveFocus()
  expect(screen.queryByText('+2 B')).toBeNull()
})
it.each([401, 403, 503])('does not substitute a stale response on HTTP %s', async (status) => {
  const user = userEvent.setup()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(await jsonResponse(body()))
    .mockResolvedValueOnce(await jsonResponse(body(), status))
  vi.stubGlobal('fetch', fetch)
  renderPage(<StorageComparison />)
  await user.click(button('Save first reading'))
  await user.click(button('Compare now'))
  expect(screen.getByRole('alert')).toBeVisible()
  expect(screen.queryByRole('group')).toBeNull()
  expect(button(status === 503 ? 'Compare now' : 'Save first reading')).toHaveFocus()
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('aborts on closure and ignores a late response', async () => {
  let resolve!: (response: Response) => void
  const fetch = vi.fn(
    () =>
      new Promise<Response>((done) => {
        resolve = done
      }),
  )
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  const first = renderPage(<StorageComparison />)
  await user.click(button('Save first reading'))
  first.unmount()
  expect(vi.mocked(globalThis.fetch).mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
  renderPage(<StorageComparison />)
  await act(async () => resolve(await jsonResponse(body())))
  expect(button('Save first reading')).toBeVisible()
})

it('ignores an Enter held down and aborts a pending read offline without resuming', async () => {
  const user = userEvent.setup()
  const fetch = vi.fn(() => new Promise<Response>(() => {}))
  vi.stubGlobal('fetch', fetch)
  renderPage(<StorageComparison />)
  button('Save first reading').focus()
  await user.keyboard('{Enter>3/}')
  expect(button('Cancel')).toHaveFocus()
  act(() => {
    window.dispatchEvent(new Event('offline'))
  })
  expect(vi.mocked(globalThis.fetch).mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
  act(() => {
    window.dispatchEvent(new Event('online'))
  })
  expect(button('Save first reading')).toHaveFocus()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('cannot reuse malformed JSON as a successful second read', async () => {
  const user = userEvent.setup()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(await jsonResponse(body()))
    .mockResolvedValueOnce(new Response('{'))
  vi.stubGlobal('fetch', fetch)
  renderPage(<StorageComparison />)
  await user.click(button('Save first reading'))
  await user.click(button('Compare now'))
  expect(screen.getByRole('alert')).toHaveTextContent('Could not get a fresh reading')
  expect(screen.queryByRole('group')).toBeNull()
  expect(button('Compare now')).toBeEnabled()
  expect(fetch).toHaveBeenCalledTimes(2)
})

it.each(['["owner","user"]', '["new","admin"]', undefined])(
  'drops the first reading and aborts on a changed or lost subject %s',
  async (subject) => {
    const user = userEvent.setup()
    const fetch = vi
      .fn()
      .mockImplementationOnce(() => jsonResponse(body()))
      .mockImplementationOnce(() => jsonResponse(body()))
      .mockReturnValueOnce(new Promise<Response>(() => {}))
    vi.stubGlobal('fetch', fetch)
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    })
    const panel = (key?: string) => (
      <QueryClientProvider client={client}>
        <StorageSettings subject={key} />
      </QueryClientProvider>
    )
    const view = render(panel('["owner","admin"]'))
    await screen.findByRole('textbox', { name: 'Transfer size (GB)' })
    await user.click(button('Save first reading'))
    await user.click(button('Compare now'))
    expect(button('Cancel')).toBeVisible()
    view.rerender(panel(subject))
    await waitFor(() => expect(fetch.mock.calls[2]?.[1]?.signal.aborted).toBe(true))
    expect(screen.queryByText(/Received by this browser/)).toBeNull()
    if (subject) expect(button('Save first reading')).toBeVisible()
    else expect(screen.queryByRole('region', { name: 'Compare space' })).toBeNull()
  },
)
