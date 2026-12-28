import { afterEach, expect, it, vi } from 'vitest'

import { prepareServerArchive } from './server-archive'
import { buildStoredZip, crc32 } from './zip-store'

const file = { path: 'a', name: 'a', size: 1, kind: 'file' as const, modifiedAt: '' }
afterEach(() => vi.unstubAllGlobals())

it.each(['short', 'extra', 'damaged', 'oversize', 'missing checksum', 'wrong type'])(
  'rejects %s responses without retrying',
  async (fault) => {
    const zip = await buildStoredZip([{ name: 'a', bytes: new Uint8Array([1]) }]).arrayBuffer()
    const bytes = new Uint8Array(zip)
    const headers = new Headers({
      'content-type': 'application/zip',
      'content-length': String(bytes.length),
      'x-archive-crc32': String(crc32(bytes)),
    })
    if (fault === 'damaged') bytes[31] = 9
    if (fault === 'oversize') headers.set('content-length', '999999999')
    if (fault === 'missing checksum') headers.delete('x-archive-crc32')
    if (fault === 'wrong type') headers.set('content-type', 'text/html')
    const body =
      fault === 'short'
        ? bytes.slice(0, -1)
        : fault === 'extra'
          ? new Uint8Array([...bytes, 1])
          : bytes
    const request = vi.fn(async () => new Response(body, { headers }))
    vi.stubGlobal('fetch', request)
    await expect(prepareServerArchive([file], new AbortController().signal)).rejects.toThrow(
      /complete ZIP/,
    )
    expect(request).toHaveBeenCalledTimes(1)
  },
)
