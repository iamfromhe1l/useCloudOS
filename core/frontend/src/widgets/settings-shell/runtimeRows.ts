import type { InstalledApplication } from '@/entities/application'

function state(app: InstalledApplication) {
  if (app.publisherRevoked === true) return 'Trust blocked'
  if (app.publisherRevoked !== undefined && app.publisherRevoked !== false) return 'Unknown'
  if (app.status === 'failed') return 'Check failed'
  if (app.status === 'stopped') return 'Stopped'
  const kind = app.manifest.runtime?.type
  if (
    app.status === 'ready' &&
    (kind === 'external' || (kind === 'native' && !app.manifest.backend))
  )
    return 'Ready'
  if (
    app.status === 'running' &&
    (kind === 'container' || (kind === 'native' && app.manifest.backend))
  )
    return 'Running'
  return 'Unknown'
}

export function runtimeReview(apps: InstalledApplication[]) {
  const counts = new Map<string, number>()
  for (const app of apps) {
    const id = app?.manifest?.metadata?.id
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const rows = apps.flatMap((app) => {
    const meta = app?.manifest?.metadata
    if (
      !meta ||
      ![meta.id, meta.version, meta.name].every(
        (value) => typeof value === 'string' && value.trim(),
      ) ||
      counts.get(meta.id) !== 1 ||
      typeof app.updateSnapshot !== 'string' ||
      !/^[a-f0-9]{64}$/.test(app.updateSnapshot)
    )
      return []
    const kind = app.manifest.runtime?.type
    const runtime =
      kind === 'native'
        ? 'Native'
        : kind === 'container'
          ? 'Container'
          : kind === 'external'
            ? 'External'
            : 'Unspecified'
    const status = state(app)
    const bytes = app.packageBytes
    return [
      {
        id: meta.id,
        name: meta.name,
        version: meta.version,
        key: JSON.stringify([meta.id, app.installedAt, app.updateSnapshot]),
        runtime,
        status,
        review: status !== 'Running' && status !== 'Ready',
        bytes:
          typeof bytes === 'number' && Number.isSafeInteger(bytes) && bytes > 0 ? bytes : undefined,
      },
    ]
  })
  return { rows, skipped: apps.length - rows.length }
}
