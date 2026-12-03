import { afterEach, expect, it, vi } from 'vitest'

import type { FileEntry } from '@/entities/file-entry'

import { prepareSelectionZip, selectionZipPlan } from './prepare-selection'
import { buildStoredZip, MAX_TOTAL_BYTES } from './zip-store'

const entry = (name: string, size = 1, kind: FileEntry['kind'] = 'file'): FileEntry => ({
  name,
  size,
  kind,
  path: 'Folder/' + name,
  modifiedAt: '',
})

afterEach(() => vi.unstubAllGlobals())

it('rejects unsafe and colliding basenames before fetching', () => {
  for (const name of ['../test', 'A\\name', 'NUL.txt', 'x.', 'C:note', 'COM¹', 'x\u0000y']) {
    expect(selectionZipPlan([entry(name)]).error).toBeTruthy()
  }
  expect(selectionZipPlan([entry('A.txt'), entry('a.txt')]).error).toBeTruthy()
  expect(selectionZipPlan([entry('é.txt'), entry('e\u0301.txt')]).error).toBeTruthy()
  expect(selectionZipPlan([entry('Folder', 0, 'directory')]).error).toBeTruthy()
  expect(selectionZipPlan([entry('large', MAX_TOTAL_BYTES + 1)]).error).toBeTruthy()
  expect(selectionZipPlan([entry('one', MAX_TOTAL_BYTES)]).error).toBe('')
})

it('rejects bodies larger or shorter than the bounded listing', async () => {
  const request = vi
    .fn()
    .mockImplementationOnce(async () => new Response(new Uint8Array([1, 2])))
    .mockImplementationOnce(async () => new Response(new Uint8Array([])))
  vi.stubGlobal('fetch', request)
  const signal = new AbortController().signal
  await expect(prepareSelectionZip([entry('short-limit')], signal, vi.fn())).rejects.toThrow(
    /changed size/,
  )
  await expect(prepareSelectionZip([entry('truncated')], signal, vi.fn())).rejects.toThrow(
    /changed size/,
  )
  expect(request).toHaveBeenLastCalledWith('/api/apps/files/content?path=Folder%2Ftruncated', {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
})

it('does not fetch another file after preparation is cancelled', async () => {
  const controller = new AbortController()
  const request = vi.fn(async () => new Response(new Uint8Array([4])))
  vi.stubGlobal('fetch', request)
  await expect(
    prepareSelectionZip([entry('one'), entry('two')], controller.signal, () => controller.abort()),
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(request).toHaveBeenCalledTimes(1)
})

it('writes the CRC, UTF-8 flag, central directory and valid offsets', async () => {
  const blob = buildStoredZip([{ name: 'é.txt', bytes: new TextEncoder().encode('123456789') }])
  const data = await blob.arrayBuffer()
  const view = new DataView(data)
  expect(view.getUint32(0, true)).toBe(0x04034b50)
  expect(view.getUint16(6, true)).toBe(0x0800)
  expect(view.getUint32(14, true)).toBe(0xcbf43926)
  const end = data.byteLength - 22
  expect(view.getUint32(end, true)).toBe(0x06054b50)
  const central = view.getUint32(end + 16, true)
  expect(view.getUint32(central, true)).toBe(0x02014b50)
  expect(view.getUint32(central + 42, true)).toBe(0)
})
