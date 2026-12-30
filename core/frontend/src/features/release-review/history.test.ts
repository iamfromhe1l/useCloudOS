import { expect, it } from 'vitest'

import { timeline } from './timeline'

const target = { app: 'photos', version: '1.2.3+build', revision: '1' }
const at = '2025-01-01T00:00:00Z'
const first = { action: 'approved', revision: '0', at, expires: '2026-01-01T00:00:00.000001Z' }
const latest = { action: 'renewed', revision: '1', at, expires: '2026-01-01T00:00:00.000002Z' }
const pin = { ...target, status: 'expired', expires: latest.expires } as const
const page = { ...target, events: [latest, first] }
it('compares exact microseconds and permits a terminal revocation', () => {
  expect(timeline(page, pin).events).toEqual(page.events)
  const revoked = { ...target, events: [{ at, revision: '1', action: 'revoked' }, first] }
  expect(timeline(revoked, { ...target, status: 'revoked' }).events[0]?.action).toBe('revoked')
  expect(() => timeline(revoked, pin)).toThrow()
})
it.each([
  { app: 'other' },
  { version: '1.2.3' },
  { revision: '01' },
  { nextBefore: '0' },
  { actor: 'id' },
  { events: [] },
  { events: [first] },
  { events: [first, latest] },
  { events: [latest, latest] },
])('rejects malformed or unrelated page %#', (patch) => {
  expect(() => timeline({ ...page, ...patch }, pin)).toThrow()
})
it.each([
  { action: 'renewed' },
  { at: '2025-02-30T00:00:00Z' },
  { at: '2025-02-01T00:00:00Z' },
  { at: '0000-01-01T00:00:00Z' },
  { expires: at },
  { expires: latest.expires },
  { key: 'x' },
  { revision: 0 },
])('rejects inconsistent decision %#', (patch) => {
  expect(() => timeline({ ...page, events: [latest, { ...first, ...patch }] }, pin)).toThrow()
})
it('requires the full page, exact exclusive cursor and monotonic times across pages', () => {
  const events = Array.from({ length: 20 }, (_, i) => ({
    ...latest,
    revision: String(20 - i),
    expires: 2050 - i + '-01-01T00:00:00Z',
  }))
  const current = { ...pin, revision: '20', expires: events[0]!.expires }
  const data = { ...target, revision: '20', events, nextBefore: '1' }
  const { older } = timeline(data, current)
  expect(older?.revision).toBe('1')
  const last = { ...target, revision: '20', events: [first] }
  expect(timeline(last, current, older).older).toBeUndefined()
  expect(() =>
    timeline({ ...last, events: [{ ...first, expires: events[19]!.expires }] }, current, older),
  ).toThrow()
  expect(() => timeline({ ...data, nextBefore: '2' }, current)).toThrow()
  expect(() => timeline({ ...data, events: events.slice(1) }, current)).toThrow()
  expect(() => timeline(data, { ...current, revision: '4096' })).toThrow()
})
