// Portable Settings export, not the wider set of files accepted by Store.
// Reconstruct canonical bytes so duplicate keys and unrecognised fields fail.
const maxInventory = 128 * 1024
const maxReport = 2048
const version = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:alpha|beta|rc)(?:[.-]\d+)?)?$/
const label = /^[\p{L}\p{M}\p{N} &'’()+-]+$/u
function valid(value: unknown, max: number, pattern: RegExp): value is string {
  return (
    typeof value === 'string' &&
    value.length <= max &&
    value.trim() === value &&
    pattern.test(value)
  )
}
function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid recovery input')
}
async function read(file: File, limit: number) {
  requireValid(file.size > 0 && file.size <= limit)
  const buffer = await file.slice(0, limit).arrayBuffer()
  requireValid(buffer.byteLength === file.size)
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer)
}
export function inventorySummary(raw: string) {
  requireValid(raw.length <= maxInventory)
  const rows: unknown = JSON.parse(raw)?.applications
  requireValid(Array.isArray(rows) && rows.length <= 256)
  const ids = new Set<string>()
  let missingNames = 0
  let missingVersions = 0
  const applications = rows.map((row) => {
    const { id, name, version: release } = row
    requireValid(valid(id, 63, /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/) && !ids.has(id))
    ids.add(id)
    if (name === undefined) missingNames++
    else requireValid(valid(name, 100, label))
    if (release === undefined) missingVersions++
    else requireValid(valid(release, 64, version))
    return { id, name, version: release }
  })
  requireValid(raw === JSON.stringify({ applications }, null, 2) + '\n')
  return {
    entries: rows.length,
    missingNames,
    missingVersions,
    metadata: !rows.length
      ? 'empty'
      : missingNames || missingVersions
        ? 'incomplete'
        : 'listed-fields-present',
    atLimit: rows.length === 256,
  }
}

export type Point = { planId: string; snapshot: string; savedAt: string }
export async function prepare(file: File, point: Point) {
  const raw = await read(file, maxInventory)
  const summary = inventorySummary(raw)
  requireValid(
    point.planId &&
      new Date(point.savedAt).toISOString() === point.savedAt &&
      /^[a-f0-9]{64}$/.test(point.snapshot),
  )
  const encoded = new TextEncoder().encode(
    JSON.stringify(['usecloudos.recovery.v1', point.planId, point.snapshot, raw]),
  )
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoded))
  return {
    format: 'usecloudos.recovery',
    version: 1,
    pairingSHA256: Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join(''),
    entries: summary.entries,
    metadata: summary.metadata,
    atLimit: summary.atLimit,
    missingNames: summary.missingNames,
    missingVersions: summary.missingVersions,
    inventoryCompleteness: 'unknown',
    restorePoint: 'listed-at-check',
    savedAt: point.savedAt,
    appData: 'unverified',
    configuration: 'unverified',
    repositoryCopy: 'unverified',
    password: 'unverified',
    contains: 'metadata-only',
  } as const
}
export type Report = Awaited<ReturnType<typeof prepare>>
export function serialize(report: Report) {
  return JSON.stringify(report, null, 2) + '\n'
}
export async function matches(file: File, expected: Report) {
  // Never render or trust imported assertions. Compare the entire v1 document.
  return (await read(file, maxReport)) === serialize(expected)
}
