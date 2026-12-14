import { describe, expect, it } from 'vitest'

import { canStickSelection } from './use-sticky-selection'

describe('selection footer geometry', () => {
  it('reserves space for actual commands and leaves a usable list', () => {
    expect(canStickSelection(390, 780, 180, 16)).toBe(true)
    expect(canStickSelection(390, 420, 180, 16)).toBe(false)
    expect(canStickSelection(390, 780, 300, 16)).toBe(false)
    expect(canStickSelection(768, 700, 200, 32)).toBe(false)
    expect(canStickSelection(1440, 780, 180, 16)).toBe(false)
    expect(canStickSelection(390, 780, 180, 32)).toBe(false)
  })
})
