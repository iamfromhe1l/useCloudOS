import { renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'

import { useConfirmedRead } from './useConfirmedRead'

const stale = {
  isSuccess: true,
  fetchStatus: 'idle' as 'idle' | 'paused' | 'fetching',
  isStale: true,
  isFetchedAfterMount: false,
}

it('requires confirmation for stale entry data and withholds it during refresh or pause', () => {
  const { result, rerender } = renderHook(useConfirmedRead, { initialProps: stale })
  expect(result.current).toBe(false)
  const read = { ...stale, isFetchedAfterMount: true }
  rerender(read)
  expect(result.current).toBe(true)
  for (const fetchStatus of ['fetching', 'paused'] as const) {
    rerender({ ...read, fetchStatus })
    expect(result.current).toBe(false)
  }
  rerender({ ...read, isSuccess: false })
  expect(result.current).toBe(false)
})

it('preserves entry confirmation when the cache expires passively', () => {
  const { result, rerender } = renderHook(useConfirmedRead, {
    initialProps: { ...stale, isStale: false },
  })
  expect(result.current).toBe(true)
  rerender(stale)
  expect(result.current).toBe(true)
})
