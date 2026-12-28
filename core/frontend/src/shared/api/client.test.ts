import { afterEach, expect, it, vi } from 'vitest'

import { ApiError, request } from './client'

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each([
  'null',
  'false',
  '42',
  '"denied"',
  '[]',
  '{',
  '<html>',
  '{"error":{"message":{"toString":0},"code":7}}',
])('preserves HTTP failure for %s', async (body) => {
  for (const status of [401, 403, 503]) {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(body, { status })))
    const failure = request('/test')
    await expect(failure).rejects.toBeInstanceOf(ApiError)
    await expect(failure).rejects.toMatchObject({
      status,
      message: 'Request failed with status ' + status,
      code: 'REQUEST_FAILED',
    })
  }
})

it('keeps the server message and code for a structured error', async () => {
  vi.stubGlobal('fetch', () =>
    Promise.resolve(
      Response.json(
        { error: { message: 'Administrator permission required', code: 'PERMISSION_DENIED' } },
        { status: 403 },
      ),
    ),
  )
  await expect(request('/test')).rejects.toMatchObject({
    status: 403,
    message: 'Administrator permission required',
    code: 'PERMISSION_DENIED',
  })
})
