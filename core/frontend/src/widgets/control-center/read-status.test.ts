import { describe, expect, it } from 'vitest'

import { activeRead } from './read-status'

describe('Control Center retained reading status', () => {
  it('labels retained values during fetch and pause; only idle settled state leaves the status to the caller', () => {
    expect(
      activeRead({ fetchStatus: 'fetching', isPending: false }, 'Checking…', '0 installed'),
    ).toBe('Checking… Last known: 0 installed')
    expect(
      activeRead({ fetchStatus: 'paused', isPending: false }, 'Checking…', '0 installed'),
    ).toBe('Waiting for connection… Last known: 0 installed')
    expect(activeRead({ fetchStatus: 'paused', isPending: true }, 'Checking…')).toBe(
      'Waiting for connection…',
    )
    expect(activeRead({ fetchStatus: 'idle', isPending: true }, 'Checking…')).toBe('Checking…')
    expect(
      activeRead({ fetchStatus: 'idle', isPending: false }, 'Checking…', '0 installed'),
    ).toBeUndefined()
  })
})
