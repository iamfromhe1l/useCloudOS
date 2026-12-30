import { expect, it } from 'vitest'

import { decodeNotifications } from './index'

const rows = Array.from({ length: 50 }, (_, i) => ({
  id: 50 - i,
  appId: i ? 'files' : 'backup',
  message: 'Ready',
  createdAt: '2026-10-14T18:04:00Z',
}))
it('retains server order, duplicate messages, and a full page of 50', () => {
  expect(decodeNotifications({ notifications: rows })).toEqual(rows)
  expect(decodeNotifications({ notifications: [] })).toEqual([])
})
it.each([
  null,
  {},
  { notifications: {} },
  { notifications: [...rows, rows[0]] },
  { notifications: [rows[0], rows[0]] },
  { notifications: [null] },
  ...[{ id: 2 ** 53 }, { id: 0 }, { message: null }, { createdAt: 0 }, { appId: 1 }].map(
    (fields) => ({ notifications: [{ ...rows[0], ...fields }] }),
  ),
])('rejects an invalid list %#', (value) => {
  expect(() => decodeNotifications(value)).toThrow()
})
