import { afterEach, expect, it, vi } from 'vitest'

import { folderArchive } from './folder-archive'
import { buildStoredZip, crc32 } from './zip-store'

afterEach(() => vi.unstubAllGlobals())
async function sample(names = ['Photos/', 'Photos/Empty/', 'Photos/a']) {
  const data = new Uint8Array(
    await buildStoredZip(
      names.map((name) => ({ name, bytes: new Uint8Array(name.endsWith('/') ? [] : [1]) })),
    ).arrayBuffer(),
  )
  const headers = new Headers({
    'content-type': 'application/zip',
    'content-disposition': 'attachment; filename="folder.zip"',
    'content-length': String(data.length),
    'x-archive-crc32': String(crc32(data)),
    'x-archive-bytes': String(names.length === 1 ? 0 : 1),
    'x-archive-files': String(names.length === 1 ? 0 : 1),
    'x-archive-folders': String(names.length === 1 ? 0 : 1),
  })
  return { data, headers }
}
function prepare() {
  return folderArchive.prepare('Documents/Photos', false, new AbortController().signal)
}
it('accepts an empty folder with a verified root', async () => {
  const { data, headers } = await sample(['Photos/'])
  const request = vi.fn(() => Promise.resolve(new Response(data, { headers })))
  vi.stubGlobal('fetch', request)
  expect((await prepare()).size).toBe(data.length)
  expect(request).toHaveBeenCalledWith(
    '/api/apps/files/archive',
    expect.objectContaining({
      credentials: 'same-origin',
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      body: JSON.stringify({ folder: { path: 'Documents/Photos', hidden: false } }),
    }),
  )
})
it.each([
  ['content-length', '0'],
  ['content-length', '34603009'],
  ['content-type', 'text/html'],
  ['x-archive-files', '01'],
  ['x-archive-files', '2'],
  ['x-archive-folders', '1024'],
  ['x-archive-folders', '-1'],
  ['x-archive-bytes', '33554433'],
  ['x-archive-bytes', '2'],
  ['x-archive-crc32', ''],
  ['x-archive-crc32', '4294967296'],
  ['content-disposition', 'attachment; filename="wrong.zip"'],
])('rejects %s=%s', async (key, value) => {
  const { data, headers } = await sample()
  if (value) headers.set(key, value)
  else headers.delete(key)
  vi.stubGlobal('fetch', async () => new Response(data, { headers }))
  await expect(prepare()).rejects.toThrow()
})
it.each([
  'short',
  'extra',
  'wrong count',
  'entry CRC',
  'checksum',
  'outside',
  'hidden',
  'internal',
])('rejects %s without fallback', async (fault) => {
  const { data, headers } = await sample([
    'Photos/',
    'Photos/Empty/',
    fault === 'outside'
      ? 'Other/a'
      : fault === 'hidden'
        ? 'Photos/.secret'
        : fault === 'internal'
          ? 'Photos/.upload-a'
          : 'Photos/a',
  ])
  if (fault === 'wrong count') data[data.length - 12] = 2
  if (fault === 'entry CRC') data[14] = 1
  if (fault === 'checksum') headers.set('x-archive-crc32', '0')
  else headers.set('x-archive-crc32', String(crc32(data)))
  const request = vi.fn(
    async () =>
      new Response(
        fault === 'short'
          ? data.slice(0, -1)
          : fault === 'extra'
            ? new Uint8Array([...data, 1])
            : data,
        { headers },
      ),
  )
  vi.stubGlobal('fetch', request)
  await expect(prepare()).rejects.toThrow()
  expect(request).toHaveBeenCalledTimes(1)
})
it.each([400, 403, 404, 408, 409, 413, 422, 429, 504])('no replay after %s', async (status) => {
  const request = vi.fn(async () => new Response('private', { status }))
  vi.stubGlobal('fetch', request)
  await expect(prepare()).rejects.toThrow(/^(?!.*private).+/)
  expect(request).toHaveBeenCalledTimes(1)
})

it('requires explicit consent for hidden source folders before POST', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  await expect(
    folderArchive.prepare('.hidden/Photos', false, new AbortController().signal),
  ).rejects.toThrow(/Include hidden/)
  expect(request).not.toHaveBeenCalled()
})

it('accepts Store files with a trailing Go data descriptor', async () => {
  const { data, headers } = await sample()
  const v = new DataView(data.buffer)
  const start = v.getUint32(data.length - 6, true)
  const file = start + 46 + 7 + 46 + 13
  const local = v.getUint32(file + 42, true)
  const result = new Uint8Array(data.length + 16)
  result.set(data.subarray(0, start))
  result.set([80, 75, 7, 8], start)
  result.set(data.subarray(file + 16, file + 28), start + 4)
  result.set(data.subarray(start), start + 16)
  result[local + 6] = 8
  result[file + 16 + 8] = 8
  result.fill(0, local + 14, local + 26)
  new DataView(result.buffer).setUint32(result.length - 6, start + 16, true)
  headers.set('content-length', String(result.length))
  headers.set('x-archive-crc32', String(crc32(result)))
  vi.stubGlobal('fetch', async () => new Response(result, { headers }))
  expect((await prepare()).size).toBe(result.length)
})
