import { request } from '@/shared/api'

type PackageRow = {
  id: string
  version: string | null
  archiveBytes?: number
  expandedBytes: number | null
}

// StrictNewVersion parses the three core numbers as unsigned 64-bit integers.
function validVersion(value: unknown) {
  if (typeof value !== 'string' || value.length > 255) return false
  const match =
    /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(
      value,
    )
  if (!match) return false
  const core = match.slice(1, 4)
  const pre = match[4]?.split('.') ?? []
  return (
    core.every((n) => n.length < 20 || (n.length === 20 && n <= '18446744073709551615')) &&
    [...core, ...pre].every((n) => !/^0\d+$/.test(n))
  )
}

export function packageReport(data: { owner: string; packages: PackageRow[] }, owner: string) {
  if (
    !owner ||
    data?.owner !== owner ||
    !Array.isArray(data.packages) ||
    data.packages.length > 128
  )
    throw new Error('Unconfirmed package report')
  const ids = new Set<string>()
  let known = 0
  let total = 0
  for (const row of data.packages) {
    if (
      typeof row?.id !== 'string' ||
      row.id.length > 63 ||
      !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(row.id) ||
      ids.has(row.id) ||
      (row.version === null ? row.expandedBytes !== null : !validVersion(row.version))
    )
      throw new Error('Invalid package')
    ids.add(row.id)
    if (
      row.archiveBytes !== undefined &&
      (!Number.isSafeInteger(row.archiveBytes) ||
        row.archiveBytes <= 0 ||
        row.archiveBytes > 128 * 1024 ** 2)
    )
      throw new Error('Invalid archive')
    if (row.expandedBytes !== null) {
      if (
        !Number.isSafeInteger(row.expandedBytes) ||
        row.expandedBytes < 0 ||
        row.expandedBytes > 256 * 1024 ** 2
      )
        throw new Error('Invalid size')
      known++
      total += row.expandedBytes
    }
  }
  const rows = [...data.packages].sort(
    (a, b) => (b.expandedBytes ?? -1) - (a.expandedBytes ?? -1) || a.id.localeCompare(b.id),
  )
  return { rows, known, total: known === rows.length ? total : null }
}

export async function measurePackages(owner: string, signal: AbortSignal) {
  const data = await request<Parameters<typeof packageReport>[0]>('/api/v1/storage/app-packages', {
    cache: 'no-store',
    signal,
  })
  return packageReport(data, owner)
}
