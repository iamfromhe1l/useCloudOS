import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { SourceComparison, SourceReview } from './PlanSourceReview'
import { pathRelation, planLabel, repositoryLabel } from './planSources'

const first = { id: 'abc1231', name: 'Pictures', source: 'photos' }
const second = { ...first, id: 'abc1232' }
describe('Shared plan configuration review', () => {
  it('compares only unambiguous components, in either direction', () => {
    expect(pathRelation('photos', 'photos')).toBe('Same path')
    expect(pathRelation('photos', 'photos/夏/1.jpg')).toBe('Path below this one')
    expect(pathRelation('photos/夏', 'photos')).toBe('Path above this one')
    for (const path of [
      'Photos',
      'photos-2026',
      'photos%2Fa',
      'photos//a',
      'photos/../x',
      'photos/.',
      'photos/',
      'photos/ x',
      'photos/\u202Efoo',
      'photos/a\\b',
      '/photos',
    ]) {
      expect(pathRelation('photos', path)).toBeUndefined()
    }
    expect(pathRelation('é', 'e\u0301')).toBeUndefined()
    expect(pathRelation('../x', '../x')).toBeUndefined()
  })
  it('distinguishes colliding names and prefixes and does not compare stale paths', () => {
    const plans = [first, second]
    expect(planLabel(first, plans)).toBe('Pictures · abc1231')
    const view = (stale: boolean) =>
      renderToStaticMarkup(<SourceComparison plan={first} plans={plans} stale={stale} />)
    expect(view(false)).toContain('Same path')
    expect(view(false)).toContain('Pictures · abc1232')
    expect(view(true)).toContain('Last known Shared source')
    expect(view(true)).not.toContain('Same path')
    expect(view(true)).not.toContain('abc1232')
  })
  it('uses the documented omitted defaults, without treating a configured location as available', () => {
    expect(repositoryLabel(undefined)).toBe('App storage')
    expect(repositoryLabel('future' as 'local')).toBe('Unknown destination')
    const view = renderToStaticMarkup(
      <SourceReview
        state={{ jobs: null, source: 'notes', destination: 'media', mediaConfigured: false }}
        stale
      />,
    )
    expect(view).toContain('Shared source · File')
    expect(view).toContain('Last known configuration')
    expect(view).toContain('no backup drive location')
    expect(view).not.toContain('App storage')
  })
})
