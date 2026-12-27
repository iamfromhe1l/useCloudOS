import { expect, it } from 'vitest'

import { logLines } from './log-lines'

it('distinguishes empty, blank and unterminated output and keeps the original text', () => {
  expect(logLines('', '')).toEqual({ text: '', total: 0, count: 0 })
  expect(logLines('\n', '')).toEqual({ text: '\n', total: 1, count: 1 })
  const text = 'One\r\n\nTwo'
  expect(logLines(text, '')).toEqual({ text, total: 3, count: 3 })
})
it('uses literal local matching and preserves order, duplicates and case', () => {
  const text = '[A].* 1\nother\n[a].* 2\n[A].* 1\n'
  expect(logLines(text, '[a].*')).toEqual({ text: '[A].* 1\n[a].* 2\n[A].* 1', count: 3, total: 4 })
  expect(logLines(text, '^other')).toEqual({ text: '', count: 0, total: 4 })
})
