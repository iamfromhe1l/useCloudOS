import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { api } from '@/shared/api'

import { readDestination, type Report, useUploadReview } from './use-upload-review'

vi.mock('@/shared/api', () => ({ api: { request: vi.fn() } }))
const request = vi.mocked(api.request)
const empty = { entries: [], total: 0, offset: 0 }
const root = { writable: true, maxUploadBytes: 100 }

it.each([
  { ...empty, total: 101 },
  { ...empty, offset: 100 },
  { ...empty, total: 1, entries: [{ name: 'a', path: 'other/a' }] },
])('requires a complete destination read', async (page) => {
  request.mockResolvedValueOnce(page)
  const check = await readDestination('docs', new AbortController().signal)
  expect(check.limit).toBeUndefined()
  expect(check.message).toMatch(/Incomplete/)
})

it('drops a pending retry on write revocation even if the delayed read succeeds', async () => {
  const file = new File(['sample'], 'a')
  const reports: Report[] = [
    {
      name: 'a',
      state: 'unknown',
      detail: 'Unknown',
      original: { file, path: 'docs/a', error: null },
    },
  ]
  const retry = vi.fn()
  const view = renderHook((enabled) => useUploadReview('docs', enabled, reports, retry), {
    initialProps: true,
  })
  request.mockResolvedValueOnce(empty).mockResolvedValueOnce(root)
  await act(() => view.result.current.check())
  expect(view.result.current.canRetry(reports[0])).toBe(true)
  expect(request).toHaveBeenLastCalledWith('/root', expect.objectContaining({ cache: 'no-store' }))
  let release!: (value: typeof root) => void
  const held = new Promise<typeof root>((resolve) => {
    release = resolve
  })
  request.mockResolvedValueOnce(empty).mockReturnValueOnce(held)
  let pending: Promise<void> | undefined
  await act(async () => {
    pending = view.result.current.check(0)
    await Promise.resolve()
  })
  view.rerender(false)
  release(root)
  await pending
  view.rerender(true)
  expect(view.result.current.canRetry(reports[0])).toBeFalsy()
  expect(retry).not.toHaveBeenCalled()
  view.unmount()
})
