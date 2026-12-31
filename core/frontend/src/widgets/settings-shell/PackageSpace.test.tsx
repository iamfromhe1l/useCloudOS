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
