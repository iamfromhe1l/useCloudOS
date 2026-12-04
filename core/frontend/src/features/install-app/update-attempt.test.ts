import { afterEach, expect, it, vi } from 'vitest'

import { checkAttempt, hasPendingUpdate, startUpdate } from './update-attempt'

afterEach(() => {
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

it('checks only the recorded attempt and requires the matching installed package for success', async () => {
  const attempt = startUpdate('example', 'target', 'previous')
  const fetch = vi
    .fn()
    .mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ result: 'success' }))))
  vi.stubGlobal('fetch', fetch)
  const state = { digest: 'other', updateSnapshot: 'current', status: 'running' }
  expect(await checkAttempt('example', state)).toBe('unknown')
  expect(hasPendingUpdate('example')).toBe(true)
  expect(await checkAttempt('example', { ...state, digest: 'target' })).toBe('success')
  expect(fetch.mock.calls[0][0]).toBe('/api/v1/apps/example/update-attempt/' + attempt)
})

it('does not infer rollback from the attempt record without the prior current snapshot', async () => {
  startUpdate('example', 'target', 'previous')
  vi.stubGlobal('fetch', () =>
    Promise.resolve(new Response(JSON.stringify({ result: 'rolled_back' }))),
  )
  const state = { digest: 'old', updateSnapshot: 'other', status: 'running' }
  expect(await checkAttempt('example', state)).toBe('unknown')
  expect(await checkAttempt('example', { ...state, updateSnapshot: 'previous' })).toBe(
    'rolled_back',
  )
})
