/** @vitest-environment jsdom */
import { act, cleanup, renderHook, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { CopySession, useCopySession } from './CopySession'

afterEach(cleanup)
it('a second begin cannot replace a pending create or clear its uncertain outcome', () => {
  const { result } = renderHook(() => useCopySession()!, { wrapper: CopySession })
  const a = new AbortController()
  const b = new AbortController()
  act(() => {
    const op = result.current.begin(a.signal)!
    op.writing = true
    expect(result.current.begin(b.signal)).toBeUndefined()
    a.abort()
  })
  expect(result.current.blocked).toBe(true)
  expect(result.current.begin(b.signal)).toBeUndefined()
  expect(screen.getByRole('alert').textContent).toContain('Check Files')
  act(() => screen.getByText('I checked Files').click())
  expect(result.current.blocked).toBe(false)
})
