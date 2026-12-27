import { ApiError } from '@usecloud/app-sdk'
import { beforeEach, expect, it, vi } from 'vitest'

import { api, uploadFile } from '@/shared/api'

import type { Plan } from './plan'
import { transfer } from './transfer'

vi.mock('@/shared/api', () => ({ api: { request: vi.fn() }, uploadFile: vi.fn() }))
const plan: Plan = {
  root: 'A',
  destination: 'Docs',
  count: 1,
  bytes: 2,
  steps: [
    { path: 'Docs/A', relative: 'A' },
    { path: 'Docs/A/x', relative: 'A/x', file: new File(['ok'], 'x') },
  ],
}
const request = vi.mocked(api.request)
const permissions = { writable: true, availableBytes: 10, maxUploadBytes: 10 }
const empty = { entries: [], offset: 0, total: 0 }
beforeEach(() => vi.resetAllMocks())

it.each([
  { ...permissions, writable: false },
  { ...permissions, availableBytes: 1 },
  { ...permissions, maxUploadBytes: 1 },
  {},
])('rechecks access and limits before creating anything', async (root) => {
  request.mockResolvedValueOnce(root)
  await transfer(plan, new AbortController().signal, vi.fn())
  expect(request).toHaveBeenCalledTimes(1)
  expect(uploadFile).not.toHaveBeenCalled()
})

it('refuses partial listings', async () => {
  request.mockResolvedValueOnce(permissions).mockResolvedValueOnce({ ...empty, total: 1 })
  expect(await transfer(plan, new AbortController().signal, vi.fn())).toContain('incomplete')
  expect(request).toHaveBeenCalledTimes(2)
})

it.each([403, 409, 504, 200])(
  'never enters an unconfirmed parent after status %i',
  async (status) => {
    request.mockResolvedValueOnce(permissions).mockResolvedValueOnce(empty)
    if (status === 200) request.mockResolvedValueOnce({ path: 'Docs/B' })
    else request.mockRejectedValueOnce(new ApiError('secret', status, 'FAILED'))
    const report = vi.fn()
    const reason = await transfer(plan, new AbortController().signal, report)
    expect(reason).toContain(
      status === 403 ? 'access' : status === 409 ? 'Already exists' : 'Unknown',
    )
    expect(reason).not.toContain('secret')
    expect(report).toHaveBeenLastCalledWith('Docs/A', reason)
    expect(request).toHaveBeenCalledTimes(3)
    expect(uploadFile).not.toHaveBeenCalled()
  },
)
