import { afterEach, expect, it, vi } from 'vitest'

import { canPreviewText, readTextPreview, TEXT_PREVIEW_LIMIT } from './text-preview'

afterEach(() => vi.unstubAllGlobals())

function response(chunks: Uint8Array[], headers?: HeadersInit, status = 200) {
  const cancel = vi.fn()
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const chunk = chunks.shift()
        if (chunk) controller.enqueue(chunk)
        else controller.close()
      },
      cancel,
    },
    { highWaterMark: 0 },
  )
  const fetch = vi.fn(async () => new Response(stream, { headers, status }))
  vi.stubGlobal('fetch', fetch)
  return { fetch, cancel }
}
const bytes = (text: string) => new TextEncoder().encode(text)
const signal = () => new AbortController().signal

it('accepts only small listed regular text files', () => {
  const entry = { name: 'Notes.TXT', kind: 'file', size: TEXT_PREVIEW_LIMIT }
  expect(canPreviewText(entry)).toBe(true)
  expect(canPreviewText({ ...entry, size: TEXT_PREVIEW_LIMIT + 1 })).toBe(false)
  expect(canPreviewText({ ...entry, size: NaN })).toBe(false)
  expect(canPreviewText({ ...entry, kind: 'symlink' })).toBe(false)
  expect(canPreviewText({ ...entry, name: 'Notes.svg' })).toBe(false)
})

it('decodes UTF-8 across chunks and uses the existing gateway without redirects or caching', async () => {
  const body = bytes('Привет\n<note>')
  const { fetch } = response([body.slice(0, 1), body.slice(1)])
  const abort = signal()
  expect(await readTextPreview('Projects/Notes & plan.txt', abort)).toBe('Привет\n<note>')
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    '/api/apps/files/content?path=Projects%2FNotes+%26+plan.txt',
    { cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: abort },
  )
  response([])
  expect(await readTextPreview('empty.txt', signal())).toBe('')
})

it('rejects both declared and actual oversize bodies and cancels reading', async () => {
  const declared = response([bytes('ignored')], {
    'content-length': String(TEXT_PREVIEW_LIMIT + 1),
  })
  await expect(readTextPreview('large.txt', signal())).rejects.toThrow('too large')
  expect(declared.cancel).toHaveBeenCalled()
  const actual = response([
    bytes('x'.repeat(TEXT_PREVIEW_LIMIT)),
    bytes('x'),
    bytes('never consumed'),
  ])
  await expect(readTextPreview('grown.txt', signal())).rejects.toThrow('too large')
  expect(actual.cancel).toHaveBeenCalled()
})

it('rejects invalid UTF-8, control bytes and non-success responses', async () => {
  response([new Uint8Array([0xc3])])
  await expect(readTextPreview('bad.txt', signal())).rejects.toThrow('plain text')
  response([new Uint8Array([0x61, 0])])
  await expect(readTextPreview('binary.txt', signal())).rejects.toThrow('plain text')
  const denied = response([bytes('private backend error')], {}, 403)
  await expect(readTextPreview('denied.txt', signal())).rejects.toThrow('not available')
  expect(denied.cancel).toHaveBeenCalled()
})

it('rejects changed or incomplete reads, including missing bodies, before presenting text', async () => {
  response([bytes('new')])
  await expect(readTextPreview('changed.txt', signal(), 4)).rejects.toMatchObject({
    reason: 'changed',
  })
  response([bytes('new')], { 'content-length': '4' })
  await expect(readTextPreview('partial.txt', signal(), 4)).rejects.toMatchObject({
    reason: 'interrupted',
  })
  vi.stubGlobal('fetch', async () => new Response(null))
  await expect(readTextPreview('missing.txt', signal(), 0)).rejects.toMatchObject({
    reason: 'interrupted',
  })
  response([bytes('Hello')], { 'content-length': '25', 'content-encoding': 'gzip' })
  expect(await readTextPreview('compressed.txt', signal(), 5)).toBe('Hello')
})

it('never offers another read for a denied or missing file', async () => {
  for (const status of [401, 403, 404, 410]) {
    const failed = response([bytes('private')], {}, status)
    await expect(readTextPreview('note.txt', signal(), 7)).rejects.toMatchObject({
      reason: 'unavailable',
    })
    expect(failed.cancel).toHaveBeenCalledOnce()
  }
})
