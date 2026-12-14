export const MAX_MIGRATION_INVENTORY_APPS = 256

export interface MigrationApp {
  id: string
  name?: string
  version?: string
}

const appId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
// Only plain display labels; do not carry URL, path, email, control or
// multiline text through the inventory. Other manifest fields are never read.
const plainName = /^[\p{L}\p{M}\p{N} &'’()+-]+$/u
// Conservative portable version: regular releases and explicit alpha/beta/rc
// numbers. Omit arbitrary build metadata and other free-form suffixes.
const portableVersion =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:alpha|beta|rc)(?:[.-]\d+)?)?$/

export function portableInventoryId(value: unknown): value is string {
  return (
    typeof value === 'string' && value.length <= 63 && value.trim() === value && appId.test(value)
  )
}

export function portableInventoryName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 100 &&
    value.trim() === value &&
    plainName.test(value)
  )
}

export function portableInventoryVersion(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 64 &&
    value.trim() === value &&
    portableVersion.test(value)
  )
}

export function inventoryRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

export function migrationInventory(applications: unknown[]) {
  const apps: MigrationApp[] = []
  let omitted = 0
  let incomplete = 0
  let limitOmitted = 0
  const seen = new Set<string>()
  for (const application of applications) {
    const metadata = inventoryRecord(
      inventoryRecord(inventoryRecord(application)?.manifest)?.metadata,
    )
    const id = metadata?.id
    const name = metadata?.name
    const version = metadata?.version
    if (!portableInventoryId(id) || seen.has(id)) {
      omitted++
      continue
    }
    seen.add(id)
    if (apps.length >= MAX_MIGRATION_INVENTORY_APPS) {
      omitted++
      limitOmitted++
      continue
    }
    const safeName = portableInventoryName(name) ? name : undefined
    const safeVersion = portableInventoryVersion(version) ? version : undefined
    if (!safeName || !safeVersion) incomplete++
    apps.push({
      id,
      ...(safeName ? { name: safeName } : {}),
      ...(safeVersion ? { version: safeVersion } : {}),
    })
  }
  return { apps, omitted, incomplete, ...(limitOmitted ? { limitOmitted } : {}) }
}

export function inventoryText(apps: MigrationApp[]) {
  return (
    JSON.stringify(
      {
        applications: apps.map(({ id, name, version }) => ({
          id,
          ...(name ? { name } : {}),
          ...(version ? { version } : {}),
        })),
      },
      null,
      2,
    ) + '\n'
  )
}
