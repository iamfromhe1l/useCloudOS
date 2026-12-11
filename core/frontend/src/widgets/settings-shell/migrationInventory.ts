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

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

export function migrationInventory(applications: unknown[]) {
  const apps: MigrationApp[] = []
  let omitted = 0
  let incomplete = 0
  const seen = new Set<string>()
  for (const application of applications) {
    const metadata = record(record(record(application)?.manifest)?.metadata)
    const id = metadata?.id
    const name = metadata?.name
    const version = metadata?.version
    if (
      typeof id !== 'string' ||
      id.length > 63 ||
      id.trim() !== id ||
      !appId.test(id) ||
      seen.has(id)
    ) {
      omitted++
      continue
    }
    seen.add(id)
    const safeName =
      typeof name === 'string' && name.length <= 100 && name.trim() === name && plainName.test(name)
        ? name
        : undefined
    const safeVersion =
      typeof version === 'string' &&
      version.length <= 64 &&
      version.trim() === version &&
      portableVersion.test(version)
        ? version
        : undefined
    if (!safeName || !safeVersion) incomplete++
    apps.push({
      id,
      ...(safeName ? { name: safeName } : {}),
      ...(safeVersion ? { version: safeVersion } : {}),
    })
  }
  return { apps, omitted, incomplete }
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
