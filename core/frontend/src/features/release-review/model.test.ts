import { expect, it } from 'vitest'

import { decision, entries, future, matched, validTarget } from './model'
const target = { app: 'photos', version: '2.0.0-rc.1+Build.003' }
const pin = {
  ...target,
  status: 'recorded' as const,
  revision: '9223372036854775807',
  expires: '2099-10-01T00:00:00.000001Z',
}
it('keeps exact canonical targets', () => {
  expect(validTarget(target)).toBe(true)
  for (const version of [
    'v1.0.0',
    '01.2.3',
    '1.0.1-00',
    '1.0',
    '1.0.0+',
    '1.2.3/4',
    '18446744073709551616.0.0',
  ])
    expect(validTarget({ ...target, version })).toBe(false)
  for (const app of ['A', 'a--b', 'x/y', 'a'.repeat(64)])
    expect(validTarget({ ...target, app })).toBe(false)
})
it('checks strict UTC dates down to microseconds', () => {
  expect(future('2099-10-01T00:00:00.000002Z', pin.expires)).toBe(true)
  for (const value of [
    pin.expires,
    '2099-02-29T00:00:00Z',
    '2099-10-01T00:00:00.0000001Z',
    '2099-10-01T01:00:00+01:00',
    '2099-10-01T24:00:00Z',
  ])
    expect(future(value, pin.expires)).toBe(false)
})
it('rejects ambiguous or mismatched snapshots', () => {
  const list = { partial: false, items: [pin] }
  expect(entries(list, target).rows).toEqual([pin])
  for (const wrong of [
    { ...list, partial: true },
    { ...list, items: [pin, pin] },
    ...[
      { version: '2.0.0' },
      { revision: 0 },
      { revision: '01' },
      { revision: '9223372036854775808' },
      { status: 'revoked' },
    ].map((p) => ({ ...list, items: [{ ...pin, ...p }] })),
  ])
    expect(() => entries(wrong, target)).toThrow()
  expect(() => matched({ package: 'signature-matched-offline' })).toThrow()
})
it('requires independent lowercase fields and preserves CAS bytes', () => {
  const form = new FormData()
  form.set('expires', pin.expires)
  for (const key of ['archiveSha256', 'contentSha256', 'signerKeyId']) form.set(key, 'a'.repeat(64))
  expect(decision('approve', undefined, form)).toEqual(Object.fromEntries(form))
  form.set('contentSha256', 'A'.repeat(64))
  expect(decision('approve', undefined, form)).toBeUndefined()
  expect(decision('renew', pin, form)).toBeUndefined()
  expect(decision('revoke', pin, form)).toEqual({ revision: pin.revision, expires: pin.expires })
  expect(decision('renew', { ...target, status: 'revoked', revision: '1' }, form)).toBeUndefined()
})
