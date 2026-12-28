import { expect, it } from 'vitest'

import { readSessions, timing } from './session-list'

const now = Date.parse('2026-10-14T20:43:00Z')
const sample = {
  current: false,
  createdAt: '2026-10-14T00:00:00Z',
  expiresAt: '2026-10-15T00:00:00Z',
  lastSeenAt: '2026-10-14T20:00:00Z',
}
it('retains only the time projection and current marker', () => {
  const result = readSessions(
    {
      sessions: [
        { ...sample, id: 'private', token: 'private', ip: 'private', fingerprint: 'private' },
      ],
    },
    now,
  )
  expect(result.current).toBeUndefined()
  expect(JSON.stringify(result)).not.toContain('private')
  expect(timing(result.others[0]!, now)).toBe('Within listed time limits')
})
it('marks the exact inactivity and expiry boundaries using the check time', () => {
  const list = readSessions(
    {
      sessions: [
        { ...sample, lastSeenAt: '2026-10-14T08:43:00Z' },
        { ...sample, expiresAt: '2026-10-14T20:43:00Z' },
        { ...sample, lastSeenAt: '2026-10-14T22:00:00Z' },
      ],
    },
    now,
  )
  expect(list.others.map((row) => timing(row, now))).toEqual([
    'Past inactivity limit',
    'Past listed expiry',
    'Check device clock',
  ])
})
it('does not infer history, complete coverage or a current session from bad records', () => {
  const rows = [
    sample,
    { ...sample, revokedAt: sample.lastSeenAt },
    null,
    { ...sample, current: null },
    { ...sample, createdAt: 'invalid' },
    { ...sample, expiresAt: sample.lastSeenAt },
  ]
  const result = readSessions({ sessions: rows })
  expect(result.partial).toBe(true)
  expect(result.others).toHaveLength(1)
  expect(readSessions({ sessions: Array(100).fill(sample) }).capped).toBe(true)
  expect(() => readSessions({ sessions: Array(101).fill(sample) })).toThrow()
  expect(() => readSessions({ sessions: Array(2).fill({ ...sample, current: true }) })).toThrow()
  expect(() => readSessions(null)).toThrow()
})

it.each([
  '2026-02-31T01:00:00Z',
  '2025-02-29T01:00:00+04:00',
  '2026-04-31T01:00:00-02:00',
  '2026-01-01T24:00:00Z',
  '2026-01-01T03:00:00+24:00',
  '2026-01-01T03:00:00-03:60',
])('rejects normalized timestamp %s', (createdAt) => {
  const list = readSessions({ sessions: [sample, { ...sample, createdAt }] }, now)
  expect(list.partial).toBe(true)
  expect(list.others).toHaveLength(1)
})
it('preserves a valid leap day and zone offsets that cross midnight', () => {
  const list = readSessions(
    {
      sessions: [
        {
          current: true,
          createdAt: '2024-02-29T00:01:00.123456789+05:30',
          lastSeenAt: '2024-02-29T04:00:00Z',
          expiresAt: '2024-02-29T18:00:00-06:00',
        },
      ],
    },
    now,
  )
  expect(list.partial).toBe(false)
  expect(list.current?.created).toBe(Date.parse('2024-02-28T18:31:00.123Z'))
  expect(list.current?.expires).toBe(Date.parse('2024-03-01T00:00:00Z'))
})
