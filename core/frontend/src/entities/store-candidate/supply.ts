type Leaf = { manifestDigest: string }
type Metadata = { release: string; revision: string; platform: string }
export type Image =
  | { app: 'jellyfin' | 'syncthing'; metadata: Metadata & Leaf }
  | { app: 'paperless'; metadata: Metadata & Record<'webserver' | 'db' | 'broker', Leaf> }

export const services = { webserver: 'Web', db: 'Database', broker: 'Broker' }
export function subject(image: Image, selected: keyof typeof services) {
  const { release: version, revision, platform } = image.metadata
  const service = image.app === 'paperless' ? selected : 'main'
  const leaf = image.app === 'paperless' ? image.metadata[selected] : image.metadata
  return {
    app: image.app,
    service,
    version,
    revision,
    platform,
    manifestDigest: leaf.manifestDigest,
  }
}
type Target = ReturnType<typeof subject>
const severity = ['critical', 'high', 'medium', 'low', 'negligible', 'unknown'] as const
const fixes = ['fixed', 'notFixed', 'wontFix', 'unknown'] as const
type Report = {
  observedAt: string
  databaseBuiltAt: string
  incomplete: boolean
  packageCount: number
  matchCount: number
  severity: Record<(typeof severity)[number], number>
  fix: Record<(typeof fixes)[number], number>
}
export type Summary =
  | 'denied'
  | 'unavailable'
  | 'unlinked'
  | 'unknown'
  | { status: 'available' | 'stale'; report: Report }

function exact(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  )
}
function count(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100000
}
function tally(value: unknown, keys: readonly string[], total: number) {
  if (!exact(value, keys)) return false
  let sum = 0
  for (const n of Object.values(value)) {
    if (!count(n)) return false
    sum += n
  }
  return sum === total
}
// Preserve sub-millisecond ordering in Go's UTC RFC3339Nano values.
function instant(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(value))
    return
  const ms = Date.parse(value)
  if (
    !Number.isFinite(ms) ||
    ms < 0 ||
    new Date(ms).toISOString().slice(0, 19) !== value.slice(0, 19)
  )
    return
  return value.slice(0, 19) + value.slice(20, -1).padEnd(9, '0')
}
function valid(value: unknown): value is Report {
  if (
    !exact(value, [
      'observedAt',
      'databaseBuiltAt',
      'incomplete',
      'packageCount',
      'matchCount',
      'severity',
      'fix',
    ])
  )
    return false
  const db = instant(value.databaseBuiltAt),
    observed = instant(value.observedAt)
  return (
    !!db &&
    !!observed &&
    db <= observed &&
    Date.parse(String(value.observedAt)) <= Date.now() &&
    typeof value.incomplete === 'boolean' &&
    count(value.packageCount) &&
    (value.packageCount > 0 || value.incomplete) &&
    count(value.matchCount) &&
    tally(value.severity, severity, value.matchCount) &&
    tally(value.fix, fixes, value.matchCount)
  )
}
export function decodeSummary(value: unknown, target: Target): Summary {
  const keys = [...Object.keys(target), 'origin', 'status', 'sbomLink']
  if (!exact(value, keys) && !exact(value, [...keys, 'report'])) return 'unavailable'
  if (value.origin !== 'unproven' || Object.entries(target).some(([k, v]) => value[k] !== v))
    return 'unavailable'
  const { status, sbomLink, report } = value
  if (status === 'unknown' && !Object.hasOwn(value, 'report')) {
    if (sbomLink === 'unknown') return 'unlinked'
    if (sbomLink === 'matched') return 'unknown'
  }
  if ((status === 'available' || status === 'stale') && sbomLink === 'matched' && valid(report))
    return { status, report }
  return 'unavailable'
}
export async function readSummary(target: Target, signal: AbortSignal): Promise<Summary> {
  const response = await fetch(
    '/api/v1/store/candidates/' + target.app + '/evidence/' + target.service,
    {
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    },
  )
  if (response.status === 401 || response.status === 403) return 'denied'
  if (
    response.status !== 200 ||
    response.headers.get('content-type')?.split(';')[0] !== 'application/json'
  )
    return 'unavailable'
  return decodeSummary(await response.json(), target)
}
