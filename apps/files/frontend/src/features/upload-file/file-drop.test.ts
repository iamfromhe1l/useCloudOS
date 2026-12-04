import { expect, it, vi } from 'vitest'

import { isFileDrag, readDroppedFiles } from './file-drop'

const file = new File(['payload'], 'chosen.txt')
const item = (entry?: { isFile: boolean; isDirectory: boolean }) => ({
  kind: 'file',
  webkitGetAsEntry: entry ? () => entry : undefined,
  getAsFile: vi.fn(() => file),
})
const payload = (items: unknown[]) => ({ items, types: ['Files'] }) as unknown as DataTransfer

it('accepts positively identified files in order and ignores accompanying text', () => {
  const valid = item({ isFile: true, isDirectory: false })
  expect(isFileDrag({ types: ['text/plain'] })).toBe(false)
  expect(isFileDrag(null)).toBe(false)
  expect(readDroppedFiles(payload([{ kind: 'string' }, valid])).files).toEqual([file])
})

it('rejects a mixed folder drop without uploading anything', () => {
  const valid = item({ isFile: true, isDirectory: false })
  const folder = item({ isFile: false, isDirectory: true })
  expect(readDroppedFiles(payload([valid, folder]))).toEqual({
    files: [],
    error: expect.stringContaining('Folders cannot'),
  })
  expect(folder.getAsFile).not.toHaveBeenCalled()
})

it('fails closed when the browser cannot distinguish a file from a folder', () => {
  expect(readDroppedFiles(payload([item()]))).toEqual({
    files: [],
    error: expect.stringContaining('Upload files'),
  })
  expect(readDroppedFiles(payload([])).error).toContain('Upload files')
})

it('enforces the same bound as the file picker', () => {
  const valid = item({ isFile: true, isDirectory: false })
  expect(readDroppedFiles(payload(Array(21).fill(valid))).files).toEqual([])
})
