import { afterEach, expect, it, vi } from 'vitest'

import { checkSubset, type Job } from '@/shared/api'

import { activityHistory, defaultReview } from './activityHistory'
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

it('confirms running only for the same valid group and start time', () => {
  const running: Job = { ...partial, status: 'running' }
  const matching = { kind: running.kind, status: 'running', startedAt: running.time, part: 3 }
  const outcome = (latest: typeof matching, job = running) =>
    activityHistory([job], defaultReview, latest).rows[0]?.outcome
  expect(outcome(matching)).toBe('running')
  expect(outcome({ ...matching, part: 4 })).toBe('unknown')
  expect(outcome({ ...matching, startedAt: '2026-12-01T10:00:01Z' })).toBe('unknown')
  expect(outcome({ ...matching, part: 9 }, { ...running, part: 9 })).toBe('unknown')
})
it('bounds the start request without retrying a timeout', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort())
  const send = vi.fn(async (_: string, init: RequestInit) => {
    init.signal?.throwIfAborted()
    return new Response(null, { status: 204 })
  })
  vi.stubGlobal('fetch', send)
  try {
    await expect(checkSubset('default', 2, new AbortController().signal)).rejects.toThrow(
      'Start not confirmed',
    )
    expect(timeout).toHaveBeenCalledWith(15000)
    expect(send).toHaveBeenCalledTimes(1)
  } finally {
    timeout.mockRestore()
  }
})
