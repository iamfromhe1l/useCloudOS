import { isMap, isScalar, isSeq, type YAMLMap } from 'yaml'

import { type DependencyStep, dependencySteps, namePattern } from './dependencies'

export interface PlanIssue {
  field: string
  reason: string
}
// Read-only release projection. No host paths, trust flags or grants.
export interface ReleaseProfile {
  plan: {
    name: string
    release: string
    platform: string
    candidate: string
    compose: string
    services: { name: string; target: string }[]
  }
  hardware: string
  database: string
  issues: PlanIssue[]
}

interface Port {
  published: number
  target: number
  protocol: 'tcp' | 'udp'
}
interface Volume {
  source: string
  target: string
  readOnly: boolean
}
export interface PlannedService {
  name: string
  image: string | null
  ports: Port[]
  volumes: Volume[]
}
export interface StaticPlan {
  dependencyOrder?: DependencyStep[] | null
  services: PlannedService[]
  namedVolumes: string[]
  issues: PlanIssue[]
}

const scalar = (node: unknown) => (isScalar(node) ? node.value : undefined)
const literal = (node: unknown) => {
  const value = scalar(node)
  return typeof value === 'string' && value.length <= 512 ? value : ''
}
const keys = (map: YAMLMap, allowed: string[]) =>
  map.items.every(({ key }) => allowed.includes(literal(key)))

function portNumber(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  if (!/^[1-9][0-9]{0,4}$/.test(String(value))) return null
  const number = Number(value)
  return number <= 65535 ? number : null
}

function portEntry(node: unknown): Port | null {
  let published: unknown
  let target: unknown
  let protocol: unknown = 'tcp'
  if (isMap(node) && keys(node, ['published', 'target', 'protocol'])) {
    published = scalar(node.get('published', true))
    target = scalar(node.get('target', true))
    if (node.has('protocol')) protocol = scalar(node.get('protocol', true))
  } else {
    const match = /^(\d+):(\d+)(?:\/(tcp|udp))?$/.exec(literal(node))
    if (!match) return null
    ;[, published, target, protocol = 'tcp'] = match
  }
  const p = portNumber(published)
  const t = portNumber(target)
  return p !== null && t !== null && (protocol === 'tcp' || protocol === 'udp')
    ? { published: p, target: t, protocol }
    : null
}

function volumeEntry(node: unknown): Volume | null {
  let source = ''
  let target = ''
  let readOnly: unknown = false
  if (isMap(node) && keys(node, ['type', 'source', 'target', 'read_only'])) {
    if (literal(node.get('type', true)) !== 'volume') return null
    source = literal(node.get('source', true))
    target = literal(node.get('target', true))
    if (node.has('read_only')) readOnly = scalar(node.get('read_only', true))
  } else {
    const match = /^([^:]+):([^:]+)(?::(ro|rw))?$/.exec(literal(node))
    if (!match) return null
    source = match[1]!
    target = match[2]!
    readOnly = match[3] === 'ro'
  }
  // Only simple absolute container paths. No host path resolution or normalization.
  if (!namePattern.test(source) || !/^\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(target))
    return null
  if (target.split('/').some((part) => part === '.' || part === '..')) return null
  return typeof readOnly === 'boolean' ? { source, target, readOnly } : null
}

function literalImage(node: unknown): string | null {
  const image = literal(node)
  // Conservative subset: explicit tag or sha256 digest on a literal image name.
  return /^(?:[a-z0-9]+(?:[._-][a-z0-9]+)*(?::[0-9]{1,5})?\/)*[a-z0-9]+(?:[._-][a-z0-9]+)*(?::[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}|@sha256:[a-f0-9]{64})$/.test(
    image,
  )
    ? image
    : null
}

function fieldEntries<T>(
  node: unknown,
  parse: (node: unknown) => T | null,
  path: string,
  issues: PlanIssue[],
  reason: string,
): T[] {
  if (!isSeq(node) || node.items.length > 32) {
    issues.push({ field: path, reason: 'Expected a list of at most 32 entries.' })
    return []
  }
  return node.items.flatMap((item, index) => {
    const parsed = parse(item)
    if (parsed !== null) return [parsed]
    issues.push({ field: path + '[' + (index + 1) + ']', reason })
    return []
  })
}

function unsupported(map: YAMLMap, allowed: string[], path: string, issues: PlanIssue[]) {
  for (const { key } of map.items) {
    const field = literal(key)
    if (!allowed.includes(field))
      issues.push({
        field: path + '.' + (field || '(non-text key)'),
        reason: 'Outside the static plan subset; value ignored.',
      })
  }
}

// Called with the bounded, already parsed YAML AST. The returned DTO has no
// executable configuration, and an issue always means the plan is incomplete.
export function buildStaticPlan(root: YAMLMap, services: YAMLMap): StaticPlan {
  const issues: PlanIssue[] = []
  const result: PlannedService[] = []
  const namedVolumes: string[] = []
  const declaredVolumeNames: string[] = []
  unsupported(root, ['services', 'volumes'], 'document', issues)
  if (root.has('volumes')) {
    const declarations = root.get('volumes', true)
    if (!isMap(declarations) || declarations.items.length > 32)
      issues.push({ field: 'volumes', reason: 'Expected at most 32 named declarations.' })
    else
      for (const { key, value } of declarations.items) {
        const name = literal(key)
        if (namePattern.test(name)) declaredVolumeNames.push(name)
        if (
          !namePattern.test(name) ||
          !(value == null || scalar(value) === null || (isMap(value) && !value.items.length))
        )
          issues.push({
            field: 'volumes.' + (name || '(non-text key)'),
            reason: 'Only literal names with empty declarations are included.',
          })
        else namedVolumes.push(name)
      }
  }
  for (const { key, value } of services.items) {
    const name = literal(key)
    const path = 'services.' + name
    if (!isMap(value) || !namePattern.test(name)) {
      issues.push({ field: path, reason: 'Expected a literal service name and mapping.' })
      continue
    }
    unsupported(value, ['image', 'ports', 'volumes', 'depends_on'], path, issues)
    const image = literalImage(value.get('image', true))
    if (!image)
      issues.push({
        field: path + '.image',
        reason: 'Use a literal image reference with an explicit tag or SHA-256 digest.',
      })
    const ports = value.has('ports')
      ? fieldEntries(
          value.get('ports', true),
          portEntry,
          path + '.ports',
          issues,
          'Use a fixed published:target port (1–65535), TCP or UDP; ranges, host IP and dynamic ports are outside this subset.',
        )
      : []
    const volumes = value.has('volumes')
      ? fieldEntries(
          value.get('volumes', true),
          volumeEntry,
          path + '.volumes',
          issues,
          'Use a declared named volume and simple absolute container target; bind paths, anonymous volumes and extra options are outside this subset.',
        )
      : []
    result.push({ name, image, ports, volumes })
  }
  const counts = (items: string[]) => {
    const seen = new Map<string, number>()
    for (const item of items) seen.set(item, (seen.get(item) ?? 0) + 1)
    return seen
  }
  const portKey = (port: Port) => port.published + '/' + port.protocol
  const portCounts = counts(result.flatMap((service) => service.ports.map(portKey)))
  const serviceNames = counts(result.map(({ name }) => name.toLowerCase()))
  const volumeNames = counts(declaredVolumeNames.map((name) => name.toLowerCase()))
  for (const name of declaredVolumeNames) {
    if (volumeNames.get(name.toLowerCase()) === 1) continue
    issues.push({
      field: 'volumes.' + name,
      reason: 'Case-only name collision; declaration excluded.',
    })
  }
  const usableVolumes = namedVolumes.filter((name) => volumeNames.get(name.toLowerCase()) === 1)
  const accepted = result.filter((service) => {
    if (serviceNames.get(service.name.toLowerCase()) === 1) return true
    issues.push({
      field: 'services.' + service.name,
      reason: 'Case-only name collision; service excluded.',
    })
    return false
  })
  for (const service of accepted) {
    const path = 'services.' + service.name
    service.ports = service.ports.filter((port) => {
      if (portCounts.get(portKey(port)) === 1) return true
      issues.push({
        field: path + '.ports',
        reason:
          'Published port ' + portKey(port) + ' is declared more than once; mapping excluded.',
      })
      return false
    })
    const targets = counts(service.volumes.map(({ target }) => target))
    service.volumes = service.volumes.filter((volume) => {
      if (!usableVolumes.includes(volume.source)) {
        issues.push({
          field: path + '.volumes',
          reason:
            'Named volume reference is missing or outside the supported declarations; mount excluded.',
        })
        return false
      }
      if (targets.get(volume.target) !== 1) {
        issues.push({
          field: path + '.volumes',
          reason: 'Container target is declared more than once; mount excluded.',
        })
        return false
      }
      return true
    })
  }
  const dependencyOrder = dependencySteps(services, accepted, issues)
  return { services: accepted, namedVolumes: usableVolumes, issues, dependencyOrder }
}
