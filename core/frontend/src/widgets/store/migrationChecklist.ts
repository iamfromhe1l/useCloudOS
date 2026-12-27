import { type MigrationApp, portableInventoryVersion } from '@/shared/lib'

import { type LocalStatus, localStatus } from './migrationReview'

type Entry = { manifest: { metadata: { id: string; version?: string } } }

// An ambiguous ID is neither absent nor safe to resolve to the first package.
export function indexEntries<T extends Entry>(entries: readonly T[] | undefined) {
  if (!entries) return
  const unique = new Map<string, T>()
  const duplicates = new Set<string>()
  const versions = new Map<string, string | undefined>()
  for (const entry of entries) {
    const { id, version } = entry.manifest.metadata
    if (versions.has(id)) {
      duplicates.add(id)
      unique.delete(id)
      versions.set(id, undefined)
    } else {
      unique.set(id, entry)
      versions.set(id, portableInventoryVersion(version) ? version : undefined)
    }
  }
  return { unique, duplicates, versions }
}
type Index = ReturnType<typeof indexEntries>
function compare(app: MigrationApp, index: Index) {
  const status = index?.duplicates.has(app.id)
    ? ('ambiguous' as const)
    : localStatus(app, index?.versions)
  return { status, version: index?.versions.get(app.id) }
}
type Status = LocalStatus | 'ambiguous'
const installedActions: Partial<Record<Status, string>> = {
  unknown: 'Refresh installed apps to confirm local state.',
  ambiguous: 'Resolve duplicate installed IDs before comparing.',
  missing: 'Decide whether this app is needed on the new server.',
  different: 'Check data compatibility with the installed release.',
  unspecified: 'Verify the original and installed versions separately.',
}
const catalogActions: Partial<Record<Status, string>> = {
  unknown: 'Refresh the catalog to check availability.',
  ambiguous: 'Resolve duplicate catalog IDs before reviewing a package.',
  missing: 'Check your trusted package source for this ID.',
  different: 'Check the offered release notes before changing versions.',
  unspecified: 'Verify the source version before choosing a package.',
}
export function migrationChecklist(apps: MigrationApp[], installed: Index, catalog: Index) {
  const rows = apps.map((app) => {
    const local = compare(app, installed)
    const offer = compare(app, catalog)
    const steps = [installedActions[local.status], catalogActions[offer.status]].filter(Boolean)
    return { app, local, offer, steps }
  })
  return {
    rows,
    unresolved: rows.filter((row) => row.steps.length > 0),
    installedCount: rows.filter(
      (row) => !['missing', 'unknown', 'ambiguous'].includes(row.local.status),
    ).length,
    missing: rows.filter((row) => row.local.status === 'missing').length,
    matches: rows.filter((row) => row.offer.status === 'same').length,
  }
}
export type ChecklistRow = ReturnType<typeof migrationChecklist>['rows'][number]
