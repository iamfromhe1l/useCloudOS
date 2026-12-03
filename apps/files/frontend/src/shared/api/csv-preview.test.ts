import { describe, expect, it } from 'vitest'

import { parseCsvPreview } from './csv-preview'

describe('parseCsvPreview', () => {
  it('handles a BOM, CRLF, quoted commas, escaped quotes and embedded newlines', () => {
    expect(parseCsvPreview('\uFEFFname,note\r\n"Smith, A.","a\n""quote"""\r\n')).toEqual([
      ['name', 'note'],
      ['Smith, A.', 'a\n"quote"'],
    ])
  })

  it('preserves empty cells and uninterpreted formula-like text', () => {
    expect(parseCsvPreview(',"",\n=1+2,,<strong>x</strong>')).toEqual([
      ['', '', ''],
      ['=1+2', '', '<strong>x</strong>'],
    ])
  })

  it.each(['', 'one', 'a;b', 'a,b\nc', 'a,b\rc,d', 'a,b"', 'a,"b', 'a,"b" ', 'a,b\n\n'])(
    'rejects unsupported input %j',
    (source) => expect(parseCsvPreview(source)).toBeNull(),
  )

  it('accepts exact limits and rejects any oversized table', () => {
    const row = Array(20).fill('x').join(',')
    expect(parseCsvPreview(Array(100).fill(row).join('\n'))).toHaveLength(100)
    expect(parseCsvPreview(Array(101).fill(row).join('\n'))).toBeNull()
    expect(parseCsvPreview(row + ',x')).toBeNull()
    expect(parseCsvPreview('a,' + 'x'.repeat(65_534))).toHaveLength(1)
    expect(parseCsvPreview('a,' + 'x'.repeat(65_535))).toBeNull()
  })
})
