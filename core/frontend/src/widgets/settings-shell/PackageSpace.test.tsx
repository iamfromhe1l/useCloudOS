import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { PackageSpace } from './PackageSpace'

const message = { owner: 'owner', packages: [{ id: 'app', version: '1.0.0', expandedBytes: 1024 }] }
afterEach(() => vi.unstubAllGlobals())
it('reads once per action and clears the last result on denial', async () => {
  const get = vi
    .fn()
    .mockResolvedValueOnce(jsonResponse(message))
    .mockResolvedValueOnce(new Response('{}', { status: 403 }))
  vi.stubGlobal('fetch', get)
  renderPage(<PackageSpace owner="owner" />)
  expect(get).not.toHaveBeenCalled()
  const action = screen.getByRole('button', { name: 'Measure sizes' })
  const user = userEvent.setup()
  await user.click(action)
  expect(await screen.findByText('app')).toBeVisible()
  expect(screen.getByText('v1.0.0')).toBeVisible()
  expect(screen.queryByLabelText(/Full version/)).toBeNull()
  expect(get).toHaveBeenCalledWith(
    '/api/v1/storage/app-packages',
    expect.objectContaining({ cache: 'no-store', signal: expect.any(AbortSignal) }),
  )
  await user.click(action)
  expect(await screen.findByText('Administrator access required.')).toBeVisible()
  expect(screen.queryByText('app')).toBeNull()
  expect(get).toHaveBeenCalledTimes(2)
})
it('discards a late result after cancellation and aborts on unmount', async () => {
  let resolve!: (value: Response) => void
  const response = new Promise<Response>((done) => {
    resolve = done
  })
  const get = vi
    .fn()
    .mockReturnValueOnce(response)
    .mockReturnValueOnce(new Promise(() => {}))
  vi.stubGlobal('fetch', get)
  const view = renderPage(<PackageSpace owner="owner" />)
  const user = userEvent.setup()
  await user.click(screen.getByText('Measure sizes'))
  await user.click(screen.getByText('Cancel'))
  expect(get.mock.calls[0][1].signal.aborted).toBe(true)
  await act(async () => {
    resolve(await jsonResponse(message))
  })
  expect(screen.queryByText('app')).toBeNull()
  await user.click(screen.getByText('Measure sizes'))
  view.unmount()
  expect(get.mock.calls[1][1].signal.aborted).toBe(true)
})

it('keeps the keyboard toggle before the package list across expansion and collapse', async () => {
  const packages = Array.from({ length: 12 }, (_, i) => ({
    id: 'app-' + i,
    version: '1.0.0',
    expandedBytes: i === 11 ? null : 1024,
  }))
  const get = vi.fn().mockResolvedValueOnce(jsonResponse({ owner: 'owner', packages }))
  vi.stubGlobal('fetch', get)
  const user = userEvent.setup()
  renderPage(<PackageSpace owner="owner" />)
  await user.click(screen.getByRole('button', { name: 'Measure sizes' }))
  const toggle = await screen.findByRole('button', { name: 'Show all 12' })
  const list = screen.getByRole('list')
  expect(screen.getByText('Partial · no total')).toBeVisible()
  expect(screen.getAllByRole('listitem')).toHaveLength(5)
  await user.tab()
  expect(toggle).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('button', { name: 'Show fewer' })).toBe(toggle)
  expect(toggle).toHaveFocus()
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getAllByRole('listitem')).toHaveLength(12)
  expect(toggle.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  expect(toggle).toHaveAttribute('aria-controls', list.id)
  await user.keyboard(' ')
  expect(toggle).toHaveFocus()
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.getAllByRole('listitem')).toHaveLength(5)
  expect(get).toHaveBeenCalledTimes(1)
})

it('keeps the full component version and marks unrepresentable rows without a total', async () => {
  const version = '1.2.3+' + 'a'.repeat(249)
  const get = vi.fn().mockResolvedValueOnce(
    jsonResponse({
      owner: 'owner',
      packages: [
        { id: 'extra', version: null, expandedBytes: null },
        { id: 'example', version, expandedBytes: 1024 },
      ],
    }),
  )
  vi.stubGlobal('fetch', get)
  renderPage(<PackageSpace owner="owner" />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Measure sizes' }))
  const toggle = await screen.findByLabelText(/Full version for example/)
  expect(screen.getAllByLabelText(/Full version/)).toHaveLength(1)
  const full = screen.getByText('v' + version)
  expect(full).not.toBeVisible()
  await user.tab()
  expect(toggle).toHaveFocus()
  await user.click(toggle)
  expect(full).toBeVisible()
  await user.click(toggle)
  expect(full).not.toBeVisible()
  expect(toggle).toHaveFocus()
  expect(screen.getByText('Version too long to display')).toBeVisible()
  expect(screen.getByText('Unpacked · Unknown')).toBeVisible()
  expect(screen.getByText('Partial · no total')).toBeVisible()
  expect(get).toHaveBeenCalledOnce()
})
