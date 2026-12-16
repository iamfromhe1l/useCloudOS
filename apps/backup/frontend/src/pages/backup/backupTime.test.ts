import { describe, expect, it } from 'vitest'

import { parseBackupTime } from './backupTime'

describe('parseBackupTime', () => {
  it('parses a valid UTC timestamp to the exact instant', () => {
    const parsed = parseBackupTime('2026-12-02T09:30:00Z')
    expect(parsed).toBeInstanceOf(Date)
    expect(parsed?.getTime()).toBe(Date.UTC(2026, 11, 2, 9, 30, 0))
    expect(parsed?.toISOString()).toBe('2026-12-02T09:30:00.000Z')
  })

  it('accepts fractional seconds', () => {
    const parsed = parseBackupTime('2026-12-02T09:30:00.250Z')
    expect(parsed?.getTime()).toBe(Date.UTC(2026, 11, 2, 9, 30, 0, 250))
  })

  it('parses a single fractional digit as milliseconds', () => {
    const parsed = parseBackupTime('2026-12-02T09:30:00.1Z')
    expect(parsed?.getTime()).toBe(Date.UTC(2026, 11, 2, 9, 30, 0, 100))
  })

  it('truncates nine fractional digits to millisecond precision', () => {
    const parsed = parseBackupTime('2026-12-02T09:30:00.123456789Z')
    expect(parsed?.getTime()).toBe(Date.UTC(2026, 11, 2, 9, 30, 0, 123))
  })

  it('rejects more than nine fractional digits', () => {
    expect(parseBackupTime('2026-12-02T09:30:00.1234567890Z')).toBeNull()
  })

  it('accepts a UTC leap day in a leap year', () => {
    const parsed = parseBackupTime('2024-02-29T00:00:00Z')
    expect(parsed?.getTime()).toBe(Date.UTC(2024, 1, 29, 0, 0, 0))
  })

  it('rejects February 29 in a non-leap year', () => {
    expect(parseBackupTime('2023-02-29T00:00:00Z')).toBeNull()
  })

  it('rejects impossible February dates', () => {
    expect(parseBackupTime('2021-02-30T00:00:00Z')).toBeNull()
    expect(parseBackupTime('2024-02-30T00:00:00Z')).toBeNull()
  })

  it('rejects other impossible calendar dates', () => {
    expect(parseBackupTime('2026-04-31T00:00:00Z')).toBeNull()
    expect(parseBackupTime('2026-13-01T00:00:00Z')).toBeNull()
    expect(parseBackupTime('2026-00-10T00:00:00Z')).toBeNull()
  })

  it('rejects out-of-range times', () => {
    expect(parseBackupTime('2026-12-02T24:00:00Z')).toBeNull()
    expect(parseBackupTime('2026-12-02T12:60:00Z')).toBeNull()
  })

  it('rejects timestamps carrying timezone offsets', () => {
    expect(parseBackupTime('2026-12-02T09:30:00+02:00')).toBeNull()
    expect(parseBackupTime('2026-12-02T09:30:00-05:00')).toBeNull()
    expect(parseBackupTime('2026-12-02T09:30:00+00:00')).toBeNull()
  })

  it('rejects timestamps without a Z suffix', () => {
    expect(parseBackupTime('2026-12-02T09:30:00')).toBeNull()
  })

  it('rejects non-string values', () => {
    expect(parseBackupTime(undefined)).toBeNull()
    expect(parseBackupTime(null)).toBeNull()
    expect(parseBackupTime(1_764_667_800_000)).toBeNull()
    expect(parseBackupTime(new Date('2026-12-02T09:30:00Z'))).toBeNull()
    expect(parseBackupTime({ toString: () => '2026-12-02T09:30:00Z' })).toBeNull()
    expect(parseBackupTime(['2026-12-02T09:30:00Z'])).toBeNull()
    expect(parseBackupTime(true)).toBeNull()
  })

  it('rejects malformed strings', () => {
    expect(parseBackupTime('')).toBeNull()
    expect(parseBackupTime('2026-12-02')).toBeNull()
    expect(parseBackupTime('not-a-date')).toBeNull()
  })
})
