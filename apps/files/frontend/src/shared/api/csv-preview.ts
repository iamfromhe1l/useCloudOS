import { TEXT_PREVIEW_LIMIT } from './text-preview'
export const CSV_PREVIEW_MAX_ROWS = 100
export const CSV_PREVIEW_MAX_COLUMNS = 20

/**
 * Parse a bounded CSV preview. Returns null when the input is not a valid
 * bounded CSV document and the caller should fall back to plain text.
 */
export function parseCsvPreview(text: string): string[][] | null {
  if (text.length > TEXT_PREVIEW_LIMIT) return null
  if (text.startsWith('\uFEFF')) {
    text = text.slice(1)
  }
  if (text.length === 0) return null

  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let quoteClosed = false
  let i = 0
  const n = text.length

  const endField = () => {
    row.push(field)
    field = ''
    quoteClosed = false
  }
  const endRow = () => {
    endField()
    if (row.length > CSV_PREVIEW_MAX_COLUMNS) return false
    rows.push(row)
    row = []
    return rows.length <= CSV_PREVIEW_MAX_ROWS
  }

  while (i < n) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (i + 1 < n && text[i + 1] === '"') {
          field += '"'
          i += 2
        } else {
          inQuotes = false
          quoteClosed = true
          i++
        }
      } else {
        field += c
        i++
      }
      continue
    }
    if (quoteClosed) {
      if (c === ',') {
        endField()
        if (row.length >= CSV_PREVIEW_MAX_COLUMNS) return null
        i++
      } else if (c === '\n') {
        if (!endRow()) return null
        i++
      } else if (c === '\r') {
        if (i + 1 >= n || text[i + 1] !== '\n') return null
        if (!endRow()) return null
        i += 2
      } else {
        return null
      }
      continue
    }
    if (c === '"') {
      if (field.length !== 0) return null
      inQuotes = true
      i++
    } else if (c === ',') {
      endField()
      if (row.length >= CSV_PREVIEW_MAX_COLUMNS) return null
      i++
    } else if (c === '\n') {
      if (!endRow()) return null
      i++
    } else if (c === '\r') {
      if (i + 1 >= n || text[i + 1] !== '\n') return null
      if (!endRow()) return null
      i += 2
    } else {
      field += c
      i++
    }
  }

  if (inQuotes) return null
  // Final line break creates no additional record; any pending content does.
  if (field.length !== 0 || row.length !== 0 || quoteClosed) {
    if (!endRow()) return null
  }

  const firstRow = rows[0]
  if (!firstRow) return null
  const columns = firstRow.length
  if (columns < 2 || columns > CSV_PREVIEW_MAX_COLUMNS) return null
  for (const r of rows) {
    if (r.length !== columns) return null
  }
  return rows
}
