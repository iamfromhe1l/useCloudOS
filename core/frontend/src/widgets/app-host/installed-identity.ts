import type { QueryClient } from '@tanstack/react-query'

import {
  applicationKeys,
  type InstalledApplication,
  type useApplicationRegistry,
} from '@/entities/application'

type Registry = NonNullable<ReturnType<typeof useApplicationRegistry>['data']>
export function resolveInstalled(registry: Registry | undefined, id: string) {
  const matches = registry?.applications.filter((entry) => entry.manifest.metadata.id === id) ?? []
  if (matches.length > 1 || registry?.systemApplications?.some((entry) => entry.id === id))
    return 'ambiguous'
  return matches[0]
}

// A retry publishes into the shared cache before React necessarily commits
// the new page. Recheck the same snapshot at both asynchronous boundaries.
export function currentInstallation(client: QueryClient, application: InstalledApplication) {
  const state = client.getQueryState<Registry>(applicationKeys.all)
  return (
    state?.status === 'success' &&
    state.fetchStatus === 'idle' &&
    resolveInstalled(state.data, application.manifest.metadata.id) === application
  )
}
