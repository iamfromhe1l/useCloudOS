import { afterEach, expect, it, vi } from 'vitest'

import { folderArchive } from './folder-archive'
import { buildStoredZip, crc32 } from './zip-store'

afterEach(() => vi.unstubAllGlobals())
// Test samples have directories followed by at most one regular file.
// Give the file a signed Store data descriptor, just like archive/zip.
function withGoHeaders(data: Uint8Array<ArrayBuffer>, names: string[]) {
  const v = new DataView(data.buffer)
  const start = v.getUint32(data.length - 6, true)
  let file = start
  for (const name of names) {
    const at = v.getUint32(file + 42, true)
    const flags = /[^ -}]/u.test(name) ? 0x800 : 0
    v.setUint16(at + 6, flags, true)
    v.setUint16(file + 8, flags, true)
    if (!name.endsWith('/')) break
    file += 46 + v.getUint16(file + 28, true)
  }
  if (names.length === 1) return data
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
  return result
}
async function sample(names = ['Photos/', 'Photos/Empty/', 'Photos/a']) {
  let data = new Uint8Array(
    await buildStoredZip(
      names.map((name) => ({ name, bytes: new Uint8Array(name.endsWith('/') ? [] : [1]) })),
    ).arrayBuffer(),
  )
  data = withGoHeaders(data, names)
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
  expect(
    new DataView(data.buffer).getUint32(
      new DataView(data.buffer).getUint32(data.length - 6, true) - 16,
      true,
    ),
  ).toBe(0x08074b50)
  vi.stubGlobal('fetch', async () => new Response(data, { headers }))
  expect((await prepare()).size).toBe(data.length)
})

it('accepts a real Go 1.27.5 Store ZIP with an empty Unicode directory and a file', async () => {
  // CreateHeader(Name, Store, ModifiedDate:33), Photos/, Photos/Пусто/, Photos/чек.txt ("a").
  const data = Uint8Array.from(
    atob(
      'UEsDBBQAAAAAAAAAIQAAAAAAAAAAAAAAAAAHAAAAUGhvdG9zL1BLAwQUAAAIAAAAACEAAAAAAAAAAAAAAAAAEgAAAFBob3Rvcy/Qn9GD0YHRgtC+L1BLAwQUAAgIAAAAACEAAAAAAAAAAAAAAAAAEQAAAFBob3Rvcy/Rh9C10LoudHh0YVBLBwhDvrfoAQAAAAEAAABQSwECFAAUAAAAAAAAACEAAAAAAAAAAAAAAAAABwAAAAAAAAAAAAAAAAAAAAAAUGhvdG9zL1BLAQIUABQAAAgAAAAAIQAAAAAAAAAAAAAAAAASAAAAAAAAAAAAAAAAACUAAABQaG90b3Mv0J/Rg9GB0YLQvi9QSwECFAAUAAgIAAAAACEAQ7636AEAAAABAAAAEQAAAAAAAAAAAAAAAABVAAAAUGhvdG9zL9GH0LXQui50eHRQSwUGAAAAAAMAAwC0AAAAlQAAAAAA',
    ),
    (c) => c.charCodeAt(0),
  )
  const { headers } = await sample()
  headers.set('content-length', String(data.length))
  headers.set('x-archive-crc32', String(crc32(data)))
  vi.stubGlobal('fetch', async () => new Response(data, { headers }))
  expect((await prepare()).size).toBe(data.length)
})

it.each([
  'CON',
  'aUx.txt',
  'NUL',
  ' PRN .bmp',
  'CONIN$.txt',
  'conout$',
  'CoM0',
  'lpt¹.log',
  'com²',
  'LPT³',
  'trail.',
  'trail ',
  'a:b',
  '<x>',
  'a?',
  'a*',
  'a|',
  'a"b',
  'a\u0001',
  'a\u0085',
  'a\ufffd',
])('rejects unsafe member %j with intact CRC', async (name) => {
  const { data, headers } = await sample(['Photos/', 'Photos/Empty/', 'Photos/' + name])
  vi.stubGlobal('fetch', async () => new Response(data, { headers }))
  await expect(prepare()).rejects.toThrow()
})

it.each([
  ['Empty', 'empty'],
  ['Café', 'Cafe\u0301'],
  ['Straße', 'STRASSE'],
  ['Σ', 'ς'],
  ['ﬀ', 'FF'],
  ['Отчёт', 'ОТЧЁТ'],
  ['ẞ', 'ss'],
])('rejects sibling aliases %s and %s', async (dir, file) => {
  const { data, headers } = await sample(['Photos/', 'Photos/' + dir + '/', 'Photos/' + file])
  vi.stubGlobal('fetch', async () => new Response(data, { headers }))
  await expect(prepare()).rejects.toThrow()
})
it.each([
  'Unix symlink',
  'FIFO',
  'device',
  'DOS directory on file',
  'internal attribute',
  'creator',
  'reader',
  'local version',
  'directory descriptor',
  'bad descriptor signature',
  'missing file descriptor',
  'local size',
])('rejects %s even with a fresh archive CRC', async (fault) => {
  const { data, headers } = await sample()
  const v = new DataView(data.buffer)
  const root = v.getUint32(data.length - 6, true)
  const file = root + 46 + 7 + 46 + 13
  const local = v.getUint32(file + 42, true)
  if (fault === 'Unix symlink' || fault === 'FIFO' || fault === 'device') {
    v.setUint16(file + 4, 0x314, true)
    v.setUint32(
      file + 38,
      (fault === 'Unix symlink' ? 0xa1ff : fault === 'FIFO' ? 0x11ff : 0x21ff) << 16,
      true,
    )
  }
  if (fault === 'DOS directory on file') data[file + 38] = 16
  if (fault === 'internal attribute') data[file + 36] = 1
  if (fault === 'creator') data[file + 5] = 3
  if (fault === 'reader') data[file + 6] = 45
  if (fault === 'local version') data[local + 4] = 45
  if (fault === 'directory descriptor') data[root + 8] = data[6] = 8
  if (fault === 'bad descriptor signature') data[root - 16] = 0
  if (fault === 'missing file descriptor') data[file + 8] = data[local + 6] = 0
  if (fault === 'local size') data[local + 18] = 1
  headers.set('x-archive-crc32', String(crc32(data)))
  vi.stubGlobal('fetch', async () => new Response(data, { headers }))
  await expect(prepare()).rejects.toThrow()
})
