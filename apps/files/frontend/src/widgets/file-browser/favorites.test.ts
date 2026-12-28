import { ApiError } from '@usecloud/app-sdk'
import { expect, it } from 'vitest'

import { favoriteLimit, favoriteStatus, pinFolder } from './favorites'

const ready = { fetchStatus: 'idle', isSuccess: true, isPlaceholderData: false, error: null }

it('preserves distinct full paths, refuses root and duplicates and caps the list', () => {
  const paths = ['First/Docs', 'Other/Docs']
  expect(pinFolder(paths, '')).toBe(paths)
  expect(pinFolder(paths, paths[0]!)).toBe(paths)
  const full = Array.from({ length: favoriteLimit }, (_, i) => String(i)).reduce(pinFolder, paths)
  expect(full).toHaveLength(favoriteLimit)
  expect(full.slice(0, 2)).toEqual(paths)
  expect(pinFolder(full, 'another')).toBe(full)
})

it('requires both current reads and distinguishes missing, revoked and unknown', () => {
  expect(favoriteStatus(ready, ready)).toBeNull()
  for (const partial of [
    { fetchStatus: 'paused' },
    { fetchStatus: 'fetching' },
    { isPlaceholderData: true },
    { isSuccess: false },
  ]) {
    expect(favoriteStatus({ ...ready, ...partial }, ready)).toBeTruthy()
    expect(favoriteStatus(ready, { ...ready, ...partial })).toBeTruthy()
  }
  const failed = (status: number) => ({
    ...ready,
    isSuccess: false,
    error: new ApiError('', status, ''),
  })
  expect(favoriteStatus(ready, failed(404))).toBe('Folder not found')
  expect(favoriteStatus(failed(404), ready)).toBe('Folder not verified')
  expect(favoriteStatus(ready, failed(403))).toBe('Access denied')
  expect(favoriteStatus(ready, failed(503))).toBe('Folder not verified')
})
