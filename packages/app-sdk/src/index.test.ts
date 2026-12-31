import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, createUseCloudClient, hasPermission, type HostContext } from './index'
afterEach(() => vi.unstubAllGlobals())
describe('versioned SDK', () => {
  it('routes through Core and handles domain errors', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: { code: 'DENIED', message: 'Denied' } }), {
          status: 403,
        }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = createUseCloudClient('hello').request('/items')
    await expect(result).rejects.toBeInstanceOf(ApiError)
    await expect(result).rejects.toMatchObject({ message: 'Denied', status: 403, code: 'DENIED' })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/apps/hello/items',
      expect.objectContaining({ credentials: 'same-origin' }),
    )
  })
  it('rejects escape paths', async () => {
    const client = createUseCloudClient('hello')
    for (const path of ['https://remote', '//remote', '/../secret'])
      await expect(client.request(path)).rejects.toThrow('relative')
  })
  it('capability checks are only UX', () => {
    expect(hasPermission({ permissions: ['system.read'] } as HostContext, 'system.read')).toBe(true)
    expect(hasPermission({ permissions: [] } as unknown as HostContext, 'docker.manage')).toBe(
      false,
    )
  })
})

it.each([
  'null',
  'false',
  '42',
  '"oops"',
  '[]',
  '{',
  '',
  '{"error":null}',
  '{"error":{"message":{},"code":[]}}',
])('keeps HTTP status on malformed error body %#', async (body) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 403 })))
  await expect(createUseCloudClient('hello').request('/items')).rejects.toMatchObject({
    name: 'ApiError',
    status: 403,
    code: 'REQUEST_FAILED',
    message: 'Application request failed',
  })
})
