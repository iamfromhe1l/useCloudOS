export type Target = { app: string; version: string }
export type Entry = Target & { revision: string } & (
    { status: 'recorded' | 'expired'; expires: string } | { status: 'revoked'; expires?: never }
  )
export type Action = 'approve' | 'renew' | 'revoke'

const numeric = /^(0|[1-9][0-9]*)$/
function bounded(value: string, max: string) {
  return (
    numeric.test(value) &&
    (value.length < max.length || (value.length === max.length && value <= max))
  )
}
export function validTarget({ app, version }: Target) {
  if (app.length > 63 || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(app) || version.length > 128)
    return false
  const parts =
    /^(\d+)\.(\d+)\.(\d+)(?:-([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*))?(?:\+[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)?$/.exec(
      version,
    )
  return (
    !!parts &&
    parts.slice(1, 4).every((n) => bounded(n, '18446744073709551615')) &&
    !parts[4]?.split('.').some((n) => /^0\d+$/.test(n))
  )
}

// Normalize only for comparison. CAS must echo the original microsecond string.
export function instant(value: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value)) return
  const whole = value.slice(0, 19)
  const date = new Date(whole + 'Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 19) !== whole) return
  return whole + '.' + value.slice(20, -1).padEnd(6, '0')
}
export function future(value: string, previous?: string) {
  const next = instant(value)
  return (
    !!next && next > instant(new Date().toISOString())! && (!previous || next > instant(previous)!)
  )
}

function entry(value: unknown): Entry {
  if (!value || typeof value !== 'object') throw new Error()
  const { app, version, status, revision, expires } = value as Record<string, unknown>
  if (
    typeof app !== 'string' ||
    typeof version !== 'string' ||
    !validTarget({ app, version }) ||
    typeof revision !== 'string' ||
    !bounded(revision, '9223372036854775807')
  )
    throw new Error()
  if (status === 'revoked' && expires === undefined) return { app, version, status, revision }
  if (
    (status === 'recorded' || status === 'expired') &&
    typeof expires === 'string' &&
    instant(expires)
  )
    return { app, version, status, revision, expires }
  throw new Error()
}
export function entries(value: unknown, exact?: Target) {
  const { items, partial } = value as Record<string, unknown>
  if (
    !Array.isArray(items) ||
    typeof partial !== 'boolean' ||
    items.length > 100 ||
    (exact && (partial || items.length > 1))
  )
    throw new Error()
  const rows = items.map(entry)
  if (
    new Set(rows.map((r) => r.app + '@' + r.version)).size !== rows.length ||
    rows.some((r) => exact && (r.app !== exact.app || r.version !== exact.version))
  )
    throw new Error()
  return { rows, partial }
}
const unknownFields =
  'registration start config data cache readOnlyMedia credentials isolation lan interface configBackup libraryBackup mediaBackup rollback'.split(
    ' ',
  )
export function matched(value: unknown) {
  const row = value as Record<string, unknown>
  if (
    row.production !== 'blocked' ||
    row.lanDefault !== 'default-off' ||
    unknownFields.some((k) => row[k] !== 'unknown') ||
    Object.keys(row).length !== unknownFields.length + 3 ||
    (row.package !== 'unknown' && row.package !== 'signature-matched-offline')
  )
    throw new Error()
  return row.package === 'signature-matched-offline'
}
export function decision(action: Action, pin: Entry | undefined, form: FormData) {
  const expires = form.get('expires')
  if (action === 'approve') {
    const [archiveSha256, contentSha256, signerKeyId] = [
      'archiveSha256',
      'contentSha256',
      'signerKeyId',
    ].map((key) => form.get(key))
    if (
      pin ||
      typeof expires !== 'string' ||
      !future(expires) ||
      ![archiveSha256, contentSha256, signerKeyId].every(
        (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v),
      )
    )
      return
    return { archiveSha256, contentSha256, signerKeyId, expires }
  }
  if (!pin || pin.status === 'revoked') return
  const cas = { revision: pin.revision, expires: pin.expires }
  if (action === 'revoke') return cas
  if (typeof expires === 'string' && future(expires, pin.expires)) return { ...cas, until: expires }
}
