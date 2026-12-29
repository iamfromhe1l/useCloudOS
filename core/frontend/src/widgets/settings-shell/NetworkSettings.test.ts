import { expect, it } from 'vitest'

import { accessReading } from './NetworkSettings'

it('separates the URL scheme from browser security and reachability', () => {
  expect(accessReading('https://home.invalid:8443', true, true, true)).toMatchObject({
    address: 'https://home.invalid:8443',
    transport: 'HTTPS',
    context: 'Secure context',
    session: 'Signed in at last check',
  })
  expect(accessReading('https://home.invalid', false, true, true).advice).toContain(
    'cannot confirm',
  )
  expect(accessReading('http://localhost', true, true, true)).toMatchObject({
    transport: 'HTTP',
    context: 'Secure context',
  })
  expect(accessReading('http://home.invalid', false, true, false)).toMatchObject({
    context: 'Not a secure context',
    session: 'Unconfirmed',
  })
  expect(accessReading('null', undefined, undefined, true)).toMatchObject({
    address: 'Unknown',
    transport: 'Unknown',
    context: 'Unknown',
    session: 'Unconfirmed',
  })
  expect(accessReading('https://home.invalid', true, false, true).session).toBe('Browser offline')
})

it.each([
  ['http://localhost', true, 'unencrypted'],
  ['http://home.invalid', false, 'unencrypted'],
  ['https://home.invalid', true, 'https'],
  ['https://home.invalid', false, 'unknown'],
  ['https://home.invalid', undefined, 'unknown'],
  ['null', true, 'unknown'],
] as const)('reports %s with secure context %s as %s', (origin, secure, protection) => {
  expect(accessReading(origin, secure, true, true).protection).toBe(protection)
})
