type Row = { current: boolean; created: number; seen: number; expires: number }

function timestamp(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
  )
    return NaN
  return Date.parse(value)
}

// Only project the fields needed for display into the query cache. The
// endpoint returns at most 100 non-revoked rows and has no history.
export function readSessions(payload: unknown, checked = Date.now()) {
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('sessions' in payload) ||
    !Array.isArray(payload.sessions) ||
    payload.sessions.length > 100
  )
    throw Error('Invalid session list')
  const rows: Row[] = []
  let partial = false
  for (const item of payload.sessions) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.current !== 'boolean' ||
      item.revoked ||
      item.revokedAt
    ) {
      partial = true
      continue
    }
    const created = timestamp(item.createdAt)
    const seen = timestamp(item.lastSeenAt)
    const expires = timestamp(item.expiresAt)
    if (![created, seen, expires].every(Number.isFinite) || created > seen || seen >= expires) {
      partial = true
      continue
    }
    rows.push({ current: item.current, created, seen, expires })
  }
  const current = rows.filter((row) => row.current)
  if (current.length > 1) throw Error('Ambiguous current session')
  return {
    checked,
    partial,
    capped: payload.sessions.length === 100,
    current: current[0],
    others: rows.filter((row) => !row.current),
  }
}
export type SessionList = ReturnType<typeof readSessions>

export function withinLimits(row: Row, checked: number) {
  return row.seen <= checked && row.expires > checked && checked - row.seen < 12 * 60 * 60 * 1000
}

export function timing(row: Row, checked: number) {
  if (row.seen > checked) return 'Check device clock'
  if (row.expires <= checked) return 'Past listed expiry'
  if (!withinLimits(row, checked)) return 'Past inactivity limit'
  return 'Within listed time limits'
}
