/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { SnapshotDiff } from './SnapshotDiff'
import { succeeded } from './testHelpers'

const jobs = [succeeded('2026-03-01T12:00:00Z', 'A'), succeeded('2026-04-01T12:00:00Z', 'B')]
const entries = [
  { snapshot: 'A', revision: 'a'.repeat(64) },
  { snapshot: 'B', revision: 'b'.repeat(64) },
]
const view = (entryCopyPoints = entries, snapshots = jobs) => (
  <SnapshotDiff
    plan="family"
    state={{ jobs, source: 'Documents', entryCopyPoints }}
    snapshots={snapshots}
    selected="B"
  />
)
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('does not offer comparison for legacy, repeated or malformed points', () => {
  const root = render(view([]))
  for (const points of [
    entries.slice(1),
    [...entries, ...entries],
    [entries[0]!, { snapshot: 'B', revision: 'bad' }],
  ]) {
    root.rerender(view(points))
    expect(screen.queryByText('Compare snapshots')).toBeNull()
  }
  root.rerender(view(entries, [...jobs, jobs[0]!]))
  expect(screen.queryByText('Compare snapshots')).toBeNull()
})
it('invalidates a held request when the earlier revision changes', async () => {
  const user = userEvent.setup()
  const get = vi.fn(() => new Promise<Response>(() => {}))
  vi.stubGlobal('fetch', get)
  const root = render(view())
  await user.click(screen.getByText('Compare snapshots'))
  await user.selectOptions(screen.getByRole('combobox'), 'A')
  expect(get).not.toHaveBeenCalled()
  await user.click(screen.getByText('Compare'))
  expect(get).toHaveBeenCalledTimes(1)
  const init = (get.mock.calls[0] as unknown as [string, RequestInit])[1]
  expect(init.signal?.aborted).toBe(false)
  root.rerender(view([{ snapshot: 'A', revision: 'c'.repeat(64) }, entries[1]!]))
  expect(init.signal?.aborted).toBe(true)
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(get).toHaveBeenCalledTimes(1)
})
it('waits beyond the gateway deadline and aborts at 45 seconds without retry', () => {
  vi.useFakeTimers()
  const get = vi.fn((_url: string, _init: RequestInit) => new Promise<Response>(() => {}))
  vi.stubGlobal('fetch', get)
  render(view())
  fireEvent.click(screen.getByText('Compare snapshots'))
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A' } })
  fireEvent.click(screen.getByText('Compare'))
  const signal = get.mock.calls[0]![1].signal!
  act(() => {
    vi.advanceTimersByTime(44_999)
  })
  expect(signal.aborted).toBe(false)
  expect(screen.getByRole('status').textContent).toBe('Comparing snapshots…')
  act(() => {
    vi.advanceTimersByTime(1)
  })
  expect(signal.aborted).toBe(true)
  expect(screen.getByRole('status').textContent).toBe('Comparison timed out.')
  act(() => {
    vi.advanceTimersByTime(45_000)
  })
  expect(get).toHaveBeenCalledTimes(1)
})
