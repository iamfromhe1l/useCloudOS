import { expect, it } from 'vitest'

import { canPinInbox } from './SessionInbox'

const ready = { isSuccess: true, fetchStatus: 'idle', isPlaceholderData: false }
it('requires an existing folder rather than a root, search or later page', () => {
  expect(canPinInbox('Intake', '', 0, ready, ready)).toBe(true)
  expect(canPinInbox('', '', 0, ready, ready)).toBe(false)
  expect(canPinInbox('Intake', 'notes', 0, ready, ready)).toBe(false)
  expect(canPinInbox('Intake', '', 100, ready, ready)).toBe(false)
})
it.each([
  { isSuccess: false },
  { isPlaceholderData: true },
  { fetchStatus: 'paused' },
  { fetchStatus: 'fetching' },
])('requires confirmed reads for both folder and storage: %o', (partial) => {
  const unavailable = { ...ready, ...partial }
  expect(canPinInbox('Intake', '', 0, unavailable, ready)).toBe(false)
  expect(canPinInbox('Intake', '', 0, ready, unavailable)).toBe(false)
})
