import { afterEach, expect, it, vi } from 'vitest'

import { readCandidate } from './index'

afterEach(() => vi.unstubAllGlobals())
it.each([
  ['syncthing', 'syncthing-review-v2'],
  ['jellyfin', 'jellyfin-build-v1'],
] as const)('requests the exact %s profile once, without fallback', async (project, profile) => {
  const fetcher = vi.fn(async () => Response.json({ profile: 'legacy' }))
  vi.stubGlobal('fetch', fetcher)
  expect(await readCandidate(project, new AbortController().signal, [{ profile }])).toBe('unknown')
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(fetcher).toHaveBeenCalledWith(
    '/api/v1/store/candidates/' + project,
    expect.objectContaining({
      mode: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json; profile="' + profile + '"' },
    }),
  )
})
