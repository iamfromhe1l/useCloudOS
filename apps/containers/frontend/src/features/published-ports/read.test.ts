import { afterEach, describe, expect, it, vi } from 'vitest'

import { readPorts } from './read'

const item = {
  id: 'a',
  name: 'A',
  state: 'running',
  image: 'example',
  status: 'Up',
  created_at: '',
}
const other = { ...item, id: 'b', name: 'B' }
const port = { protocol: 'tcp', container_port: 80, host_port: 1234 }
const data = { ...item, ports: [port] }
const signal = new AbortController().signal
afterEach(() => vi.unstubAllGlobals())
it('deduplicates address aliases, separates protocols and flags only repeated mappings', async () => {
  const get = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        ...item,
        ports: [port, port, { ...port, protocol: 'udp' }, { ...port, host_port: 0 }],
      }),
    )
    .mockResolvedValueOnce(Response.json({ ...other, ports: [port] }))
  vi.stubGlobal('fetch', get)
  const result = await readPorts([item, other], signal)
  expect(result.rows.map((r) => [r.item.id, r.protocol, r.repeated])).toEqual([
    ['a', 'tcp', true],
    ['b', 'tcp', true],
    ['a', 'udp', false],
  ])
  expect(get.mock.calls.map((c) => c[0])).toEqual([
    '/api/apps/containers/containers/a',
    '/api/apps/containers/containers/b',
  ])
})
it.each([
  { id: 'replacement' },
  { name: 'renamed' },
  { state: 'exited' },
  { ports: [port, { ...port, protocol: 'unknown' }] },
  { ports: Array(129).fill(port) },
  { ports: [{ ...port, host_port: -1 }] },
])('keeps unknown observations separate %#', async (patch) => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ ...data, ...patch }))
      .mockResolvedValueOnce(Response.json({ ...other, ports: [port] })),
  )
  const result = await readPorts([item, other], signal)
  expect(result.missing).toEqual([item])
  expect(result.rows).toMatchObject([{ item: other, repeated: false }])
})
it.each([401, 403])('drops all evidence on %i', async (status) => {
  const get = vi
    .fn()
    .mockResolvedValueOnce(Response.json(data))
    .mockResolvedValueOnce(new Response(null, { status }))
  vi.stubGlobal('fetch', get)
  await expect(readPorts([item, other, { ...item, id: 'c' }], signal)).rejects.toMatchObject({
    status,
  })
  expect(get).toHaveBeenCalledTimes(2)
})
it('rejects duplicate or unsafe IDs and oversized selections before any request', async () => {
  const get = vi.fn()
  vi.stubGlobal('fetch', get)
  for (const items of [
    [item, item],
    [{ ...item, id: '..' }],
    Array.from({ length: 9 }, (_, i) => ({ ...item, id: String(i) })),
  ])
    await expect(readPorts(items, signal)).rejects.toThrow()
  expect(get).not.toHaveBeenCalled()
})
it('does not accept a late response or dispatch remaining requests after cancel', async () => {
  const controller = new AbortController()
  const get = vi.fn().mockResolvedValue(Response.json(data))
  vi.stubGlobal('fetch', get)
  const task = readPorts([item, other], controller.signal)
  controller.abort()
  await expect(task).rejects.toMatchObject({ name: 'AbortError' })
  expect(get).toHaveBeenCalledTimes(1)
})

describe.each([401, 403])('HTTP %i', (status) => {
  it.each(['null', '{', '42', 'false', '"denied"', '[]'])(
    'stops before C for error body %#',
    async (body) => {
      const get = vi
        .fn()
        .mockResolvedValueOnce(Response.json(data))
        .mockResolvedValueOnce(new Response(body, { status }))
        .mockResolvedValueOnce(Response.json({ ...data, id: 'c' }))
      vi.stubGlobal('fetch', get)
      await expect(readPorts([item, other, { ...item, id: 'c' }], signal)).rejects.toMatchObject({
        name: 'ApiError',
        status,
      })
      expect(get.mock.calls.map(([path, init]) => [path, init.method ?? 'GET'])).toEqual([
        ['/api/apps/containers/containers/a', 'GET'],
        ['/api/apps/containers/containers/b', 'GET'],
      ])
    },
  )
})
it('keeps confirmed rows around a missing container', async () => {
  const get = vi
    .fn()
    .mockResolvedValueOnce(Response.json(data))
    .mockResolvedValueOnce(new Response('null', { status: 404 }))
    .mockResolvedValueOnce(Response.json({ ...data, id: 'c' }))
  vi.stubGlobal('fetch', get)
  const result = await readPorts([item, other, { ...item, id: 'c' }], signal)
  expect(result.missing).toEqual([other])
  expect(result.rows.map((row) => row.item.id)).toEqual(['a', 'c'])
})
