/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { HostContext } from '@usecloud/app-sdk'
import { AppContextProvider } from '@usecloud/app-sdk/react'
import { afterEach, expect, it, vi } from 'vitest'

import { SnapshotSearch } from './SnapshotSearch'

const grants = ['storage.shared.read', 'background.run']
function panel(permissions = grants) {
  return (
    <AppContextProvider context={{ permissions } as HostContext}>
      <SnapshotSearch {...props} />
    </AppContextProvider>
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it.each(['cancel', 'limit', 'other'])(
  'keeps keyboard focus when the pending action disappears: %s',
  async (step) => {
    let reply!: (response: Response) => void
    const pending = new Promise<Response>((resolve) => {
      reply = resolve
    })
    const read = vi.fn(() => pending)
    vi.stubGlobal('fetch', read)
    render(
      <>
        {panel()}
        <button>Next action</button>
      </>,
    )
    const button = (name: string) => screen.getByRole('button', { name })
    fireEvent.click(button('Search snapshot'))
    const input = screen.getByLabelText('Name or path')
    fireEvent.change(input, { target: { value: 'Notes' } })
    const submit = button('Search')
    submit.focus()
    fireEvent.click(submit)
    expect(document.activeElement).toBe(input)
    const cancel = button('Cancel search')
    cancel.focus()
    if (step === 'cancel') fireEvent.click(cancel)
    if (step === 'other') button('Next action').focus()
    reply(new Response(null, { status: 413 }))
    if (step !== 'cancel') await screen.findByRole('alert')
    expect(document.activeElement).toBe(step === 'other' ? button('Next action') : input)
    expect(read).toHaveBeenCalledTimes(1)
  },
)

const props = {
  scope: { plan: 'home', source: 'Docs', snapshot: 'spring', revision: 'a'.repeat(64) },
  time: '2026-03-01T10:00:00Z',
  canCopy: false,
  busy: false,
  open: vi.fn(),
}
const button = (name: string) => screen.getByRole('button', { name })
async function folder(path: string) {
  const read = vi.fn<typeof fetch>().mockResolvedValueOnce(
    Response.json({
      ...props.scope,
      query: 'Notes',
      complete: true,
      matches: [{ path, kind: 'directory', size: 0 }],
    }),
  )
  vi.stubGlobal('fetch', read)
  const view = render(panel())
  fireEvent.click(button('Search snapshot'))
  const input = screen.getByLabelText('Name or path')
  fireEvent.change(input, { target: { value: 'Notes' } })
  fireEvent.click(button('Search'))
  fireEvent.click(await screen.findByRole('button', { name: 'Open folder ' + path }))
  expect(screen.getByText('This folder is empty.')).toBeTruthy()
  expect(read).toHaveBeenCalledTimes(1)
  return { read, view, input }
}

it.each(['query', 'back', 'permission', 'collapse'])(
  'aborts the selected subtree on %s and drops late responses',
  async (step) => {
    const { read, view, input } = await folder('A/Notes')
    let reply!: (response: Response) => void
    read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          reply = resolve
        }),
    )
    fireEvent.click(button('Download folder TAR'))
    if (step === 'query') fireEvent.change(input, { target: { value: 'Other' } })
    if (step === 'back') fireEvent.click(button('Back to results'))
    if (step === 'collapse') fireEvent.click(button('Search snapshot'))
    if (step === 'permission') {
      view.rerender(panel([]))
      view.rerender(panel())
    }
    expect(read.mock.calls[1]?.[1]?.signal?.aborted).toBe(true)
    await act(async () => reply(new Response(null, { status: 403 })))
    expect(screen.queryByRole('region', { name: 'Folder contents' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(read).toHaveBeenCalledTimes(2)
  },
)
it('does not rewrite decomposed names for a TAR request', async () => {
  await folder('Notes-e\u0301')
  expect(screen.getByText('TAR unavailable for this path.')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Download folder TAR' })).toBeNull()
})
it.each([401, 403, 404, 409])(
  'invalidates the search on %i without stealing focus',
  async (status) => {
    const { read, input } = await folder('A/Notes')
    read.mockResolvedValueOnce(new Response(null, { status }))
    fireEvent.click(button('Download folder TAR'))
    const search = button('Search')
    search.focus()
    await screen.findByRole('alert')
    expect(document.activeElement).toBe(search)
    expect(screen.queryByText('A/Notes')).toBeNull()
    expect((input as HTMLInputElement).value).toBe('Notes')
    expect(read).toHaveBeenCalledTimes(2)
  },
)

it('keeps an overlong percent-encoded path readable without offering TAR', async () => {
  const path = [...Array(12).fill('旅'.repeat(80)), 'Notes'].join('/')
  await folder(path)
  expect(screen.getByText('TAR unavailable for this path.')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Download folder TAR' })).toBeNull()
})
