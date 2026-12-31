import { request } from '@/shared/api'

type PackageRow = {
  id: string
  version: string
  archiveBytes?: number
  expandedBytes: number | null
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
      typeof row.version !== 'string' ||
      !/^[0-9][a-zA-Z0-9.+-]{0,127}$/.test(row.version)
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
