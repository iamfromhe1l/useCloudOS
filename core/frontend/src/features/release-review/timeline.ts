import { type Entry, instant } from './model'

export type Decision = {
  revision: string
  at: string
  action: 'approved' | 'renewed' | 'revoked'
  expires?: string
}
export type Timeline = { events: Decision[]; older?: Decision }

function fields(raw: unknown, keys: string[]) {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(raw, key))
  )
    throw new Error()
  return raw as Record<string, unknown>
}
function timestamp(value: unknown) {
  if (typeof value !== 'string' || value.startsWith('0000') || !instant(value)) throw new Error()
  return value
}

// The server verifies the whole chain. Check the exact descending slice and
// its boundary with the preceding page before exposing any row.
export function timeline(raw: unknown, pin: Entry, before?: Decision): Timeline {
  const head = Number(pin.revision)
  const start = before ? Number(before.revision) - 1 : head
  if (
    !Number.isInteger(head) ||
    head < 0 ||
    head >= 4096 ||
    String(head) !== pin.revision ||
    start < 0 ||
    start > head ||
    (head - start) % 20 !== 0
  )
    throw new Error()
  const more = start >= 20
  const page = fields(raw, [
    'app',
    'version',
    'revision',
    'events',
    ...(more ? ['nextBefore'] : []),
  ])
  if (
    page.app !== pin.app ||
    page.version !== pin.version ||
    page.revision !== pin.revision ||
    !Array.isArray(page.events) ||
    page.events.length !== Math.min(20, start + 1) ||
    (more && page.nextBefore !== String(start - 19))
  )
    throw new Error()
  let newer = before
  const events = page.events.map((value, index): Decision => {
    const n = start - index
    const revision = String(n)
    const revoked = n === head && pin.status === 'revoked'
    const action = revoked ? 'revoked' : n === 0 ? 'approved' : 'renewed'
    const row = fields(value, ['revision', 'action', 'at', ...(revoked ? [] : ['expires'])])
    const at = timestamp(row.at)
    const expires = revoked ? undefined : timestamp(row.expires)
    if (
      row.revision !== revision ||
      row.action !== action ||
      (revoked && n === 0) ||
      (n === head && expires !== pin.expires) ||
      (expires && instant(expires)! <= instant(at)!) ||
      (newer && instant(at)! > instant(newer.at)!) ||
      (newer?.expires && expires && instant(expires)! >= instant(newer.expires)!)
    )
      throw new Error()
    newer = { revision, action, at, expires }
    return newer
  })
  return { events, older: more ? events.at(-1) : undefined }
}
