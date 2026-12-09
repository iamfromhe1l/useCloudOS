import { isMap, isScalar, isSeq, parseDocument, type YAMLMap } from 'yaml'

export const MAX_COMPOSE_BYTES = 64 * 1024
const MAX_SERVICES = 40
const MAX_ENTRIES = 32
const MAX_VALUE = 512

export interface ComposeService {
  name: string
  image: string | null
  ports: string[]
  volumes: string[]
}

export type ComposePreview =
  | { kind: 'empty' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; services: ComposeService[]; volumes: string[]; warnings: string[] }

const error = (message: string): ComposePreview => ({ kind: 'error', message })

function text(node: unknown, allowNumber = false): string | null {
  if (!isScalar(node)) return null
  const value = node.value
  if (typeof value === 'string' && value.trim() && value.length <= MAX_VALUE) return value
  if (allowNumber && typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

function ignoredFields(map: YAMLMap, allowed: string[], context: string, warnings: string[]) {
  const ignored = map.items
    .filter(({ key }) => !allowed.includes(text(key) ?? ''))
    .map(({ key }) => text(key) ?? 'non-text field')
  if (ignored.length) warnings.push(context + ': ignored fields — ' + ignored.join(', '))
}

function entries(
  map: YAMLMap,
  key: 'ports' | 'volumes',
  context: string,
  warnings: string[],
): string[] {
  if (!map.has(key)) return []
  const node = map.get(key, true)
  if (!isSeq(node)) {
    warnings.push(context + ': ' + key + ' must be a list; not shown.')
    return []
  }
  if (node.items.length > MAX_ENTRIES) {
    warnings.push(context + ': ' + key + ' exceeds the preview limit; not shown.')
    return []
  }
  const fields =
    key === 'ports'
      ? ['target', 'published', 'protocol', 'host_ip', 'mode']
      : ['type', 'source', 'target', 'read_only']
  return node.items.flatMap((item, index) => {
    const short = text(item, key === 'ports')
    if (short !== null) return [short]
    const label = context + ': ' + key + ' entry ' + (index + 1)
    if (isMap(item)) {
      ignoredFields(item, fields, label, warnings)
      const values = fields.flatMap((field) => {
        if (!item.has(field)) return []
        const value = item.get(field, true)
        const display =
          field === 'read_only' && isScalar(value) && typeof value.value === 'boolean'
            ? String(value.value)
            : text(value, key === 'ports')
        if (display === null) warnings.push(label + ': ' + field + ' not shown.')
        return display === null ? [] : [field + ': ' + display]
      })
      if (values.length) return [values.join(' · ')]
    }
    warnings.push(label + ': unsupported entry; not shown.')
    return []
  })
}

/** Project selected YAML AST scalars only. No alias expansion, interpolation or execution. */
export function parseCompose(source: string): ComposePreview {
  if (
    source.length > MAX_COMPOSE_BYTES ||
    new TextEncoder().encode(source).length > MAX_COMPOSE_BYTES
  )
    return error('Compose files must be 64 KiB or smaller.')
  if (!source.trim()) return { kind: 'empty' }
  try {
    const doc = parseDocument(source, { schema: 'core', strict: true, uniqueKeys: true })
    if (doc.errors.length || doc.warnings.length)
      return error(
        'The YAML could not be read. Check the syntax and use a single plain YAML document.',
      )
    if (!isMap(doc.contents)) return error('The Compose document must be a mapping.')
    const root = doc.contents
    const services = root.get('services', true)
    if (!isMap(services)) return error('A Compose document needs a services mapping.')
    if (!services.items.length) return error('No services were declared in this Compose document.')
    if (services.items.length > MAX_SERVICES) return error('Preview supports up to 40 services.')
    const warnings: string[] = []
    ignoredFields(root, ['services', 'volumes'], 'Document', warnings)
    const result: ComposeService[] = []
    for (const { key, value } of services.items) {
      const name = text(key)
      if (!name || !isMap(value)) return error('Each service must have a text name and a mapping.')
      const context = 'Service ' + name
      ignoredFields(value, ['image', 'ports', 'volumes'], context, warnings)
      const image = text(value.get('image', true))
      if (image === null) warnings.push(context + ': no readable image declared.')
      result.push({
        name,
        image,
        ports: entries(value, 'ports', context, warnings),
        volumes: entries(value, 'volumes', context, warnings),
      })
    }
    const volumes: string[] = []
    if (root.has('volumes')) {
      const declarations = root.get('volumes', true)
      if (!isMap(declarations) || declarations.items.length > MAX_ENTRIES)
        warnings.push('Document volumes are not a mapping within the preview limit; not shown.')
      else
        for (const { key, value } of declarations.items) {
          const name = text(key)
          if (name) volumes.push(name)
          else warnings.push('A volume declaration has no readable name.')
          if (isMap(value) && value.items.length)
            warnings.push('Volume declaration options are not interpreted.')
          else if (value != null && !(isScalar(value) && value.value === null) && !isMap(value))
            warnings.push('A volume declaration has unsupported options.')
        }
    }
    return { kind: 'ready', services: result, volumes, warnings }
  } catch {
    return error('The YAML could not be read. Check the syntax and document size.')
  }
}
