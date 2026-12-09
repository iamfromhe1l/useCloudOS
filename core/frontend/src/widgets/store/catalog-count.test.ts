import { describe, expect, it } from 'vitest'

import { describeResultCount } from './catalog-count'

describe('describeResultCount', () => {
  it('counts plain catalog apps', () => {
    expect(describeResultCount(1, '', false)).toBe('1 app')
    expect(describeResultCount(5, '', false)).toBe('5 apps')
  })
  it('trims the query and reports search results', () => {
    expect(describeResultCount(1, '  alpha  ', false)).toBe('1 result for "alpha"')
    expect(describeResultCount(2, 'photo', false)).toBe('2 results for "photo"')
  })
  it('reports the installed filter count', () => {
    expect(describeResultCount(1, '', true)).toBe('1 installed app')
    expect(describeResultCount(3, '', true)).toBe('3 installed apps')
  })
  it('prefers the search wording when query and filter combine', () => {
    expect(describeResultCount(2, 'photo', true)).toBe('2 results for "photo"')
  })
})
