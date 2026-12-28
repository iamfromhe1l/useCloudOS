import { afterEach, expect, it, vi } from 'vitest'

const manifest = { runtime: { type: 'native' as const } }

import { checkAttempt, hasPendingUpdate, startUpdate } from './update-attempt'

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it('checks only the recorded attempt and requires the matching installed package for success', async () => {
  const attempt = startUpdate('example', 'target', 'previous')
  const fetch = vi
    .fn()
    .mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ result: 'success' }))))
  vi.stubGlobal('fetch', fetch)
  const state = { manifest, digest: 'other', updateSnapshot: 'current', status: 'running' }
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
  const state = { manifest, digest: 'old', updateSnapshot: 'other', status: 'running' }
  expect(await checkAttempt('example', state)).toBe('unknown')
  expect(await checkAttempt('example', { ...state, updateSnapshot: 'previous' })).toBe(
    'rolled_back',
  )
})

it('only accepts ready for an application without a backend or container runtime', async () => {
  startUpdate('example', 'target', 'previous')
  vi.stubGlobal('fetch', () =>
    Promise.resolve(new Response(JSON.stringify({ result: 'rolled_back' }))),
  )
  const state = { digest: 'old', updateSnapshot: 'previous', status: 'ready' }
  expect(await checkAttempt('example', { ...state, manifest })).toBe('rolled_back')
  expect(
    await checkAttempt('example', {
      ...state,
      manifest: {
        ...manifest,
        backend: { type: 'native', executable: 'fixture', socket: 'fixture.sock', routes: [] },
      },
    }),
  ).toBe('unknown')
  expect(
    await checkAttempt('example', {
      ...state,
      manifest: { runtime: { type: 'container', image: 'fixture', internalPort: 8080 } },
    }),
  ).toBe('unknown')
})

it('blocks another submission if the browser denies tab storage', () => {
  const denied = () => {
    throw new DOMException('Blocked', 'SecurityError')
  }
  const getter = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(denied)
  try {
    expect(hasPendingUpdate('example')).toBe(true)
  } finally {
    getter.mockRestore()
  }
})
