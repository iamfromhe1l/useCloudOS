import type { InstalledApplication } from '@/entities/application'

function packagePath(value: unknown, prefix: string) {
  return (
    typeof value === 'string' &&
    value.startsWith(prefix) &&
    /^[A-Za-z0-9_./-]+$/.test(value) &&
    value.split('/').every((part) => part && part !== '.' && part !== '..')
  )
}

// Only interpret the runtime observation. Core owns manifest and permission validation.
function nativeState({ manifest, status }: InstalledApplication) {
  const { backend, frontend, metadata, permissions } = manifest
  if (status === 'ready' && backend === undefined) {
    if (
      frontend?.type === 'web-component' &&
      packagePath(frontend.entry, 'frontend/') &&
      frontend.entry.endsWith('.js') &&
      typeof frontend.element === 'string' &&
      /^[a-z][a-z0-9]*-[a-z0-9-]+$/.test(frontend.element)
    )
      return 'Ready'
    if (
      frontend?.type === 'external' &&
      typeof frontend.url === 'string' &&
      /^https?:\/\/.+/.test(frontend.url)
    )
      return 'Ready'
  }
  if (
    status === 'running' &&
    backend?.type === 'native' &&
    packagePath(backend.executable, 'backend/') &&
    backend.socket === metadata.id + '.sock' &&
    Array.isArray(permissions) &&
    Array.isArray(backend.routes) &&
    backend.routes.length > 0 &&
    backend.routes.every(
      (route) =>
        ['GET', 'POST', 'PUT', 'DELETE'].includes(route?.method) &&
        typeof route.path === 'string' &&
        route.path.startsWith('/') &&
        !route.path.includes('..') &&
        typeof route.permission === 'string' &&
        route.permission.trim() &&
        permissions.includes(route.permission),
    )
  )
    return 'Running'
  return 'Unknown'
}

function state(app: InstalledApplication) {
  if (app.publisherRevoked === true) return 'Trust blocked'
  if (app.publisherRevoked !== undefined && app.publisherRevoked !== false) return 'Unknown'
  if (app.status === 'failed') return 'Check failed'
  if (app.status === 'stopped') return 'Stopped'
  const kind = app.manifest.runtime?.type
  if (kind === 'native') return nativeState(app)
  if (kind === 'external' && app.status === 'ready') return 'Ready'
  if (kind === 'container' && app.status === 'running') return 'Running'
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
