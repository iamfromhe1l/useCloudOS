import type { BackupState, PlanSummary } from '@/shared/api'

// Compare only literal, unambiguous Shared-relative paths returned by Backup.
// Never clean, case-fold, decode or resolve them against a filesystem.
export function sharedPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    !/[\\\p{Cc}\p{Cf}\uFFFD]/u.test(value) &&
    value
      .split('/')
      .every((part) => part !== '' && part !== '.' && part !== '..' && part.trim() === part)
  )
}

export function pathRelation(source: string, other: string) {
  if (!sharedPath(source) || !sharedPath(other)) return
  if (source === other) return 'Same path'
  if (other.startsWith(source + '/')) return 'Path below this one'
  if (source.startsWith(other + '/')) return 'Path above this one'
}

export function planLabel(plan: PlanSummary, plans: PlanSummary[]) {
  const peers = plans.filter((other) => other.id !== plan.id && other.name === plan.name)
  if (!peers.length) return plan.name
  const prefix = plan.id.slice(0, 6)
  return (
    plan.name + ' · ' + (peers.some((other) => other.id.slice(0, 6) === prefix) ? plan.id : prefix)
  )
}

export function repositoryLabel(
  destination: BackupState['destination'],
  mediaConfigured?: boolean,
) {
  switch (destination) {
    case 'media':
      return mediaConfigured === true ? 'Configured backup drive' : 'Backup drive'
    case 'local':
    case undefined:
      return 'App storage'
    default:
      return 'Unknown destination'
  }
}
