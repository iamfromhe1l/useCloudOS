import { ApiError } from '@usecloud/app-sdk'
import { afterEach, expect, it, vi } from 'vitest'

import type { FileEntry } from '@/entities/file-entry'
import { api } from '@/shared/api'

import { allowed, moveBatch } from './batch-move'

const items: FileEntry[] = ['Archive', 'Notes', 'Plans'].map((name, i) => ({
  name,
  path: 'Work/' + name,
  kind: i ? 'file' : 'directory',
  modifiedAt: '',
  size: 0,
}))
afterEach(() => {
  vi.restoreAllMocks()
})
it('excludes the source, selected trees, links and mixed parents', () => {
  expect(allowed(items, 'Work')).toBe(false)
  expect(allowed(items, 'Work/Archive/old')).toBe(false)
  expect(allowed(items, 'Work/Archives')).toBe(true)
  expect(
    allowed(
      items.map((item) => ({ ...item, kind: 'symlink' })),
      'Docs',
    ),
  ).toBe(false)
  expect(allowed([...items, { ...items[0]!, path: 'Other/Archive' }], 'Docs')).toBe(false)
})
it.each([
  [new Error('offline'), 'unknown'],
  [new ApiError('denied', 403, 'PERMISSION_DENIED'), 'blocked'],
  [new ApiError('timeout', 504, 'OPERATION_TIMEOUT'), 'unknown'],
] as const)('stops without retrying after %s', async (error, result) => {
  const request = vi
    .spyOn(api, 'request')
    .mockResolvedValueOnce({ writable: true })
    .mockRejectedValueOnce(error)
  const report = vi.fn()
  await moveBatch(items, '', new AbortController().signal, report)
  expect(report.mock.calls).toEqual([[0, result]])
  expect(request).toHaveBeenCalledTimes(2)
})
it('checks access again between writes and stops on a read-only root', async () => {
  const request = vi
    .spyOn(api, 'request')
    .mockResolvedValueOnce({ writable: true })
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce({ writable: false })
  const report = vi.fn()
  await moveBatch(items, '', new AbortController().signal, report)
  expect(report.mock.calls).toEqual([
    [0, 'moved'],
    [1, 'blocked'],
  ])
  expect(request.mock.calls.map(([path]) => path)).toEqual(['/root', '/move', '/root'])
})

it('stops before POST if access ends during the writable root read', async () => {
  let revoked = false
  const request = vi.spyOn(api, 'request').mockImplementationOnce(async () => {
    revoked = true
    return { writable: true }
  })
  const report = vi.fn()
  await moveBatch(items, '', new AbortController().signal, report, () => revoked)
  expect(request.mock.calls.map(([path]) => path)).toEqual(['/root'])
  expect(report).not.toHaveBeenCalled()
})

it('does not report or continue a late reply after teardown', async () => {
  const controller = new AbortController()
  const request = vi
    .spyOn(api, 'request')
    .mockResolvedValueOnce({ writable: true })
    .mockImplementationOnce(async () => {
      controller.abort()
    })
  const report = vi.fn()
  await moveBatch(items, '', controller.signal, report)
  expect(request.mock.calls.map(([path]) => path)).toEqual(['/root', '/move'])
  expect(report).not.toHaveBeenCalled()
})

it.each(['root', 'post'])('never resumes after a connection change during %s', async (stage) => {
  const connection = new AbortController()
  const request = vi.spyOn(api, 'request').mockImplementation(async (path) => {
    if (path === '/root') {
      if (stage === 'root') connection.abort()
      return { writable: true }
    }
    connection.abort()
    // A late successful response cannot validate the previous session.
    return undefined
  })
  const report = vi.fn()
  await moveBatch(items, '', new AbortController().signal, report, () => false, connection.signal)
  expect(request.mock.calls.map(([path]) => path)).toEqual(
    stage === 'root' ? ['/root'] : ['/root', '/move'],
  )
  expect(report.mock.calls).toEqual(stage === 'root' ? [] : [[0, 'unknown']])
})
