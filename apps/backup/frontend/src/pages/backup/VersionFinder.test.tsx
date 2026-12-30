/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { CopySession } from '@/features/restore-copy'

import { VersionFinder } from './VersionFinder'
const permission = vi.hoisted(() => vi.fn(() => true))
vi.mock('@usecloud/app-sdk/react', () => ({ usePermission: permission }))
const dates = ['a', 'b', 'c', 'd'].map((id, i) => ({
  id,
  revision: id.repeat(64),
  date: 'Jan ' + (i + 1),
  iso: '2026-01-0' + (i + 1) + 'T00:00:00Z',
}))
const view = () => (
  <CopySession>
    <VersionFinder dates={dates} plan="family" source="Docs" />
  </CopySession>
)
function setup() {
  const get = vi.fn((_url: string, _init: RequestInit): Promise<Response> => new Promise(() => {}))
  vi.stubGlobal('fetch', get)
  const ui = render(view())
  fireEvent.click(screen.getByText('Find versions'))
  const field = screen.getByRole('textbox')
  fireEvent.change(field, { target: { value: 'plan' } })
  const boxes = screen.getAllByRole('checkbox')
  boxes.slice(0, 3).forEach((e) => fireEvent.click(e))
  expect((boxes[3] as HTMLInputElement).disabled).toBe(true)
  expect(get).not.toHaveBeenCalled()
  return { get, field, boxes, ui }
}
function reply(id: string) {
  return Response.json({
    plan: 'family',
    source: 'Docs',
    snapshot: id,
    revision: id.repeat(64),
    query: 'plan',
    complete: true,
    matches: [{ path: 'Plan.txt', kind: 'file', size: 12 }],
  })
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  permission.mockReturnValue(true)
})
it('sequences at most three exact revisions and discards the timeline on a query change', async () => {
  const { get, field } = setup()
  let release!: (response: Response) => void
  get
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          release = r
        }),
    )
    .mockResolvedValueOnce(reply('b'))
    .mockResolvedValueOnce(reply('c'))
  fireEvent.click(screen.getByText('Search dates'))
  expect(get).toHaveBeenCalledTimes(1)
  release(reply('a'))
  await screen.findByText('Snapshots checked: 3')
  expect(
    get.mock.calls.map(([url]) => new URL(url, 'https://local').searchParams.get('revision')),
  ).toEqual(dates.slice(0, 3).map((d) => d.revision))
  expect(screen.getAllByText('Plan.txt')).toHaveLength(3)
  fireEvent.change(field, { target: { value: 'other' } })
  expect(screen.queryByText('Plan.txt')).toBeNull()
})
it.each([
  [401, 'Session expired'],
  [403, 'Access denied'],
  [409, 'Snapshot changed'],
  [413, 'Search limit reached'],
  [503, 'Search unavailable'],
] as const)('discards earlier hits on %i', async (status, message) => {
  const { get } = setup()
  get.mockResolvedValueOnce(reply('a')).mockResolvedValueOnce(new Response(null, { status }))
  fireEvent.click(screen.getByText('Search dates'))
  await screen.findByText('Retry search')
  expect(screen.getByRole('status').textContent).toContain(message)
  expect(screen.queryByText('Plan.txt')).toBeNull()
  expect(get).toHaveBeenCalledTimes(2)
})
it.each(['cancel', 'select', 'revoke', 'unmount', 'timeout'])(
  'ignores late results after %s',
  async (reason) => {
    const { get, boxes, ui } = setup()
    vi.useFakeTimers()
    let release!: (response: Response) => void
    get.mockImplementationOnce(
      () =>
        new Promise((r) => {
          release = r
        }),
    )
    fireEvent.click(screen.getByText('Search dates'))
    if (reason === 'cancel') {
      const cancel = screen.getByText('Cancel search')
      cancel.focus()
      fireEvent.click(cancel)
      expect(document.activeElement).toBe(screen.getByRole('textbox'))
    } else if (reason === 'select') fireEvent.click(boxes[0]!)
    else if (reason === 'revoke') {
      permission.mockReturnValue(false)
      ui.rerender(view())
    } else if (reason === 'timeout') act(() => vi.advanceTimersByTime(45000))
    else ui.unmount()
    expect(get.mock.calls[0]![1].signal?.aborted).toBe(true)
    await act(async () => release(reply('a')))
    expect(get).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Plan.txt')).toBeNull()
  },
)
