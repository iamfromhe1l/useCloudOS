import { describe, expect, it } from 'vitest'

import { parseCoreBuildVersion } from './build-version'

describe('parseCoreBuildVersion', () => {
  it('uses the running build identity from the Go endpoint', () => {
    expect(
      parseCoreBuildVersion({
        version: 'v0.4.0-rc.1',
        commit: '299a433e11d5',
        build_time: '2026-12-04T06:35:00Z',
      }),
    ).toEqual({
      version: 'v0.4.0-rc.1',
      commit: '299a433e11d5',
      buildTime: '2026-12-04T06:35:00Z',
    })
  })

  it('keeps development builds distinct from missing metadata', () => {
    expect(
      parseCoreBuildVersion({ version: 'dev', commit: 'unknown', build_time: 'unknown' }),
    ).toEqual({
      version: 'dev',
      commit: null,
      buildTime: null,
    })
  })

  it('does not silently normalize invalid calendar dates', () => {
    expect(
      parseCoreBuildVersion({ version: 'dev', commit: 'abc', build_time: '2026-02-31T12:00:00Z' }),
    ).toEqual({ version: 'dev', commit: null, buildTime: null })
  })

  it.each([null, {}, { version: '' }, { version: 1 }, { version: 'v'.repeat(65) }])(
    'rejects malformed builds',
    (input) => expect(() => parseCoreBuildVersion(input)).toThrow('invalid build version payload'),
  )
})
