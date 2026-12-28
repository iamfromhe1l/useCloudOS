import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { type FolderArchiveAdapter, useFolderDownload } from './index'

afterEach(cleanup)
function Harness({ adapter, path }: { adapter: FolderArchiveAdapter; path: string }) {
  const { action, dialog } = useFolderDownload(document.body, { adapter, path }, 'test')
  return (
    <>
      {action}
      {dialog}
    </>
  )
}
function view(
  prepare: FolderArchiveAdapter['prepare'],
  path = 'Photos/Trip',
  supportsHidden = false,
) {
  return <Harness path={path} adapter={{ prepare, supportsHidden }} />
}
function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

it.each(['', '/', '..', 'a/../b'])('does not offer root or unsafe path %s', (path) => {
  render(view(vi.fn(), path))
  expect(screen.queryByRole('button')).toBeNull()
})

it('requires explicit preparation and separate save, with no hidden items by default', async () => {
  const prepare = vi.fn().mockResolvedValue(new Blob(['test']))
  render(view(prepare))
  click('Download folder')
  expect(screen.getByText('Shared/Photos/Trip')).toBeVisible()
  expect(screen.getByText('Hidden items excluded')).toBeVisible()
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(prepare).not.toHaveBeenCalled()
  click('Prepare ZIP')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save ZIP' })).toHaveFocus())
  expect(prepare).toHaveBeenCalledWith('Photos/Trip', false, expect.any(AbortSignal))
})

it('uses opt-in only when available and never leaks adapter errors or falls back', async () => {
  const prepare = vi.fn().mockRejectedValue(new Error('private detail'))
  render(view(prepare, 'Trip', true))
  click('Download folder')
  const hidden = screen.getByRole('checkbox')
  expect(hidden).not.toBeChecked()
  fireEvent.click(hidden)
  click('Prepare ZIP')
  await screen.findByText(/Could not prepare or verify/)
  expect(prepare).toHaveBeenCalledWith('Trip', true, expect.any(AbortSignal))
  expect(screen.queryByText(/private detail|Save ZIP/)).toBeNull()
  click('Close')
  click('Download folder')
  expect(screen.getByRole('checkbox')).not.toBeChecked()
})

it.each(['cancel', 'change', 'revoke'])('discards late data after %s', async (action) => {
  let resolve!: (blob: Blob) => void
  const prepare = vi.fn<FolderArchiveAdapter['prepare']>(
    () =>
      new Promise<Blob>((done) => {
        resolve = done
      }),
  )
  const ui = render(view(prepare))
  click('Download folder')
  click('Prepare ZIP')
  if (action === 'cancel') click('Cancel preparation')
  else if (action === 'change') ui.rerender(view(prepare, 'New'))
  else ui.unmount()
  expect(prepare.mock.calls[0]?.[2].aborted).toBe(true)
  await act(async () => resolve(new Blob(['late'])))
  expect(screen.queryByRole('button', { name: 'Save ZIP' })).toBeNull()
})
