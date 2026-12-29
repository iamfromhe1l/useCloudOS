import { describe, expect, it } from 'vitest'

import { cn } from '../src/lib/cn'

describe('semantic utility composition', () => {
  it('keeps a semantic text size and paired text colour', () => {
    expect(cn('text-label-large', 'text-on-primary')).toBe('text-label-large text-on-primary')
    expect(cn('text-body-medium text-on-surface', 'text-label-large')).toBe(
      'text-on-surface text-label-large',
    )
  })
  it('replaces a semantic radius rather than stacking competing classes', () => {
    expect(cn('rounded-shape-medium', 'rounded-full')).toBe('rounded-full')
    expect(cn('rounded-shape-panel', 'rounded-shape-control')).toBe('rounded-shape-control')
    expect(cn('rounded-shape-window-inner', 'rounded-shape-pill')).toBe('rounded-shape-pill')
    expect(cn('data-[state=on]:rounded-full', 'data-[state=on]:rounded-shape-large')).toBe(
      'data-[state=on]:rounded-shape-large',
    )
  })
})

it('keeps each material type role independent of foreground color', () => {
  for (const family of ['display', 'headline', 'title', 'body', 'label']) {
    for (const size of ['small', 'medium', 'large']) {
      const role = 'text-' + family + '-' + size
      expect(cn('text-body-medium', role, 'text-on-surface')).toBe(role + ' text-on-surface')
    }
  }
})
