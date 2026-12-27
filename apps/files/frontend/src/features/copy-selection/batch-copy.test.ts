import { ApiError } from '@usecloud/app-sdk'
import { expect, it, vi } from 'vitest'

import { type FileEntry } from '@/entities/file-entry'
import { api } from '@/shared/api'

import { planCopy, runCopyBatch } from './batch-copy'
import { allocateCopyNames } from './copy-names'

const entry = (name: string, size = 10, kind: FileEntry['kind'] = 'file'): FileEntry => ({
  name,
  path: 'Folder/' + name,
  kind,
  size,
  modifiedAt: '',
})

it('preserves extensions and avoids existing, original and generated destination names', () => {
  expect(
    allocateCopyNames(['draft.md', 'draft copy.md', '.env'], ['draft copy 2.md', '.env copy']),
  ).toEqual(['draft copy 3.md', 'draft copy copy.md', '.env copy 2'])
})

it('truncates to whole UTF-8 code points and keeps the suffix and extension', () => {
  const name = allocateCopyNames(['🧪'.repeat(62) + '.txt'], [])[0]!
  expect(name).toMatch(/^(?:🧪)+ copy\.txt$/u)
  expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(255)
})

it('rejects mixed, oversized and over-count selections instead of silently skipping files', () => {
  expect(planCopy([entry('note')], [entry('note copy')], 100).targets[0]?.name).toBe('note copy 2')
  expect(planCopy([entry('note'), entry('folder', 0, 'directory')], [], 100).targets).toEqual([])
  expect(planCopy([entry('note', 101)], [], 100).targets).toEqual([])
  expect(
    planCopy(
      Array.from({ length: 11 }, (_, i) => entry(String(i))),
      [],
      100,
    ).targets,
  ).toEqual([])
  expect(planCopy([entry('huge', 101 * 1024 * 1024)], [], 1024 * 1024 * 1024).targets).toEqual([])
})

const targets = planCopy(
  ['one', 'two', 'three'].map((name) => entry(name)),
  [],
  200,
).targets

it('continues past known conflicts and stops on unconfirmed transfers without retrying', async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new ApiError('conflict', 409, 'ALREADY_EXISTS'))
    .mockRejectedValueOnce(new TypeError('network'))
  const report = vi.fn()
  await runCopyBatch(targets, new AbortController().signal, () => false, report, request)
  expect(request).toHaveBeenCalledTimes(2)
  expect(report.mock.calls).toEqual([
    [0, 'conflict'],
    [1, 'unconfirmed'],
  ])
})

it('does not start another transfer after the current one if stopped', async () => {
  let stop = false
  const request = vi.fn(async () => {
    stop = true
  })
  const report = vi.fn()
  await runCopyBatch(targets, new AbortController().signal, () => stop, report, request)
  expect(request).toHaveBeenCalledTimes(1)
  expect(report.mock.calls).toEqual([[0, 'copied']])
})

it('does not submit after access changes during the final read', async () => {
  const root = vi.spyOn(api, 'request').mockResolvedValue({ writable: true })
  const write = vi.fn()
  const stop = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
  try {
    await runCopyBatch(
      targets.map((t) => ({ ...t, folder: 'Archive' })),
      new AbortController().signal,
      stop,
      vi.fn(),
      write,
    )
    expect(root).toHaveBeenCalledOnce()
    expect(write).not.toHaveBeenCalled()
  } finally {
    root.mockRestore()
  }
})
