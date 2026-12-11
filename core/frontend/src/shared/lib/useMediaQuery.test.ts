import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { useCompactShell } from './useMediaQuery'

afterEach(() => vi.unstubAllGlobals())

it('uses the noncompact server fallback when matchMedia is unavailable', () => {
  vi.stubGlobal('matchMedia', undefined)
  const { result } = renderHook(useCompactShell)
  expect(result.current).toBe(false)
})

it('tracks actual query changes and unsubscribes on unmount', () => {
  const media = Object.assign(new EventTarget(), { matches: false })
  const add = vi.spyOn(media, 'addEventListener')
  const remove = vi.spyOn(media, 'removeEventListener')
  const matchMedia = vi.fn(() => media)
  vi.stubGlobal('matchMedia', matchMedia)
  const { result, unmount } = renderHook(useCompactShell)
  expect(matchMedia).toHaveBeenCalledWith('(max-width: 599px)')
  expect(result.current).toBe(false)
  act(() => {
    media.matches = true
    media.dispatchEvent(new Event('change'))
  })
  expect(result.current).toBe(true)
  act(() => {
    media.matches = false
    media.dispatchEvent(new Event('change'))
  })
  expect(result.current).toBe(false)
  unmount()
  expect(remove).toHaveBeenCalledWith('change', add.mock.calls[0]![1])
})
