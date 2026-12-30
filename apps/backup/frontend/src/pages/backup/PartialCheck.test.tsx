import { afterEach, expect, it, vi } from 'vitest'

import { checkSubset, type Job } from '@/shared/api'

import { subsetLabel } from './BackupRepositorySettings'
import { render } from './testHelpers'

const partial: Job = {
  kind: 'check-subset',
  part: 3,
  status: 'succeeded',
  time: '2026-12-01T10:00:00Z',
}
afterEach(() => vi.unstubAllGlobals())
it('keeps group evidence separate from full integrity and restore', () => {
  const page = render({ jobs: [partial] })
  expect(page).toContain('Group 3 of 8 · Passed')
  expect(page).toContain('Never checked')
  expect(page).not.toContain('Trial passed')
  expect(subsetLabel({ source: 'a', jobs: [partial] }, true)).toContain('last known')
  expect(subsetLabel({ source: 'a', jobs: [{ ...partial, status: 'running' }] }, false)).toContain(
    'Last reported',
  )
  expect(subsetLabel({ source: 'a', jobs: [{ ...partial, part: 9 }] }, false)).toBe('Group unknown')
})
it.each([403, 404, 405, 409, 500, 200])('does not retry or fall back on %i', async (status) => {
  const send = vi.fn(async () => new Response(null, { status }))
  vi.stubGlobal('fetch', send)
  await expect(checkSubset('default', 8, new AbortController().signal)).rejects.toThrow()
  expect(send).toHaveBeenCalledExactlyOnceWith(
    '/api/apps/backup/check-subset?part=8&plan=default',
    expect.objectContaining({ method: 'POST', redirect: 'error', cache: 'no-store' }),
  )
})
it('rejects invalid groups before sending and never retries lost responses', async () => {
  const send = vi.fn().mockRejectedValue(new Error('private'))
  vi.stubGlobal('fetch', send)
  for (const n of [0, 9, 1.5, NaN])
    await expect(checkSubset('default', n, new AbortController().signal)).rejects.toThrow()
  expect(send).not.toHaveBeenCalled()
  await expect(checkSubset('default', 1, new AbortController().signal)).rejects.toThrow(
    'Start not confirmed',
  )
  expect(send).toHaveBeenCalledTimes(1)
})
