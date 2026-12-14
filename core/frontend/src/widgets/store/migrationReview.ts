import {
  inventoryRecord,
  MAX_MIGRATION_INVENTORY_APPS,
  type MigrationApp,
  portableInventoryId,
  portableInventoryName,
  portableInventoryVersion,
} from '@/shared/lib'

export const MAX_INVENTORY_BYTES = 256 * 1024
export const MAX_INVENTORY_APPS = MAX_MIGRATION_INVENTORY_APPS

export type MigrationReview =
  | { status: 'empty' }
  | { status: 'reading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; apps: MigrationApp[] }

const invalid = (message: string): MigrationReview => ({ status: 'error', message })

/** Only the existing application inventory shape is supported. No imported
 * fields are interpreted as package sources or instructions. */
export function parseInventory(text: string): MigrationReview {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return invalid('Could not read JSON. Choose an application inventory exported by useCloudOS.')
  }
  const object = inventoryRecord(value)
  if (
    !object ||
    Object.keys(object).some((key) => key !== 'applications') ||
    !Array.isArray(object.applications)
  )
    return invalid('Unsupported inventory format. Expected an applications list from useCloudOS.')
  if (object.applications.length > MAX_INVENTORY_APPS)
    return invalid('This inventory exceeds the limit of ' + MAX_INVENTORY_APPS + ' applications.')
  const seen = new Set<string>()
  const apps: MigrationApp[] = []
  for (const value of object.applications) {
    const entry = inventoryRecord(value)
    if (!entry || Object.keys(entry).some((key) => !['id', 'name', 'version'].includes(key)))
      return invalid('The inventory contains unsupported application fields.')
    const { id, name, version } = entry
    if (!portableInventoryId(id) || seen.has(id))
      return invalid('An application identifier is invalid or repeated.')
    if ('name' in entry && !portableInventoryName(name))
      return invalid('An application name is not in the supported portable format.')
    if ('version' in entry && !portableInventoryVersion(version))
      return invalid('An application version is not in the supported portable format.')
    seen.add(id)
    apps.push({
      id,
      ...(typeof name === 'string' ? { name } : {}),
      ...(typeof version === 'string' ? { version } : {}),
    })
  }
  return { status: 'ready', apps }
}

export async function readInventory(file: Pick<File, 'size' | 'text'>): Promise<MigrationReview> {
  if (file.size > MAX_INVENTORY_BYTES) return invalid('Choose an inventory no larger than 256 KiB.')
  try {
    return parseInventory(await file.text())
  } catch {
    return invalid('Could not read the selected file. Choose it again.')
  }
}

export type LocalStatus = 'unknown' | 'missing' | 'same' | 'different' | 'unspecified'

export function localStatus(
  app: MigrationApp,
  installed: ReadonlyMap<string, string | undefined> | undefined,
): LocalStatus {
  if (!installed) return 'unknown'
  if (!installed.has(app.id)) return 'missing'
  const version = installed.get(app.id)
  if (!app.version || !portableInventoryVersion(version)) return 'unspecified'
  return app.version === version ? 'same' : 'different'
}
