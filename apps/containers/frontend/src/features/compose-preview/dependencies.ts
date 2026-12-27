import { isMap, isScalar, isSeq, type YAMLMap } from 'yaml'

import type { PlanIssue } from './staticPlan'

export const namePattern = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/

export interface DependencyStep {
  service: string
  requires: string[]
}

// Use only declarations accepted by the static plan. Never resolve an alias,
// infer a condition or present a partial ordering as a complete one.
export function dependencySteps(
  services: YAMLMap,
  accepted: readonly { name: string }[],
  issues: PlanIssue[],
): DependencyStep[] | null | undefined {
  const graph = new Map<string, string[]>()
  const names = accepted.map((service) => service.name)
  const declared = services.items.some(({ value }) => isMap(value) && value.has('depends_on'))
  if (!declared) return undefined
  for (const name of names) {
    const service = services.get(name, true)
    const requires: string[] = []
    graph.set(name, requires)
    if (!isMap(service) || !service.has('depends_on')) continue
    const value = service.get('depends_on', true)
    const field = 'services.' + name + '.depends_on'
    if (!isSeq(value) || !value.items.length || value.items.length > 32) {
      issues.push({
        field,
        reason:
          'Use a short list of 1–32 service names. Conditions and long syntax are not supported.',
      })
      continue
    }
    for (const item of value.items) {
      const target =
        isScalar(item) && item.type !== 'BLOCK_LITERAL' && item.type !== 'BLOCK_FOLDED'
          ? item.value
          : undefined
      if (typeof target !== 'string' || !namePattern.test(target)) {
        issues.push({
          field,
          reason: 'Expected literal service names without interpolation or aliases.',
        })
      } else if (target === name) {
        issues.push({ field, reason: 'A service cannot depend on itself.' })
      } else if (!names.includes(target)) {
        issues.push({
          field,
          reason: 'Missing or ambiguous service. Check the exact spelling and case.',
        })
      } else if (requires.includes(target)) {
        issues.push({ field, reason: 'A dependency is listed more than once.' })
      } else requires.push(target)
    }
  }
  if (issues.length) return null
  // At most 40 services. Keep declaration order for ties.
  const order: DependencyStep[] = []
  while (graph.size) {
    const next = [...graph].find(([, requires]) => requires.every((name) => !graph.has(name)))
    if (!next) {
      issues.push({
        field: 'services',
        reason: 'Dependency cycle. Remove circular references before reviewing the order.',
      })
      return null
    }
    const [service, requires] = next
    order.push({ service, requires })
    graph.delete(service)
  }
  return order
}
