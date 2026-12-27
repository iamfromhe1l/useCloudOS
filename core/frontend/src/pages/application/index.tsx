import { useLocation, useParams } from 'react-router-dom'

import { AppWindow, useApplicationRegistry } from '@/entities/application'
import { LoadingState } from '@/shared/ui'
import {
  AppHost,
  AppHostErrorBoundary,
  ApplicationRecovery,
  resolveInstalled,
} from '@/widgets/app-host'
export function ApplicationPage() {
  const params = useParams()
  const { search } = useLocation()
  const registry = useApplicationRegistry()
  const id = params.appId ?? ''
  const app = resolveInstalled(registry.data, id)
  const route = (params['*'] ? '/' + params['*'] : '/') + search
  // Keep the window's registry observers mounted across failures. Mounting
  // a new observer on each error would restart the failed initial read.
  if (registry.isPending && !registry.isFetched)
    return (
      <AppWindow appId="home" title="Opening application">
        <LoadingState />
      </AppWindow>
    )
  if (!app || app === 'ambiguous')
    return (
      <AppWindow appId="home" title="Application unavailable">
        <ApplicationRecovery
          key={params.appId}
          kind={
            !registry.isSuccess || registry.fetchStatus !== 'idle'
              ? 'registry'
              : app === 'ambiguous'
                ? 'ambiguous'
                : 'absent'
          }
        />
      </AppWindow>
    )
  return (
    <AppWindow appId={id}>
      <AppHostErrorBoundary key={JSON.stringify([id, app.manifest.metadata.version, app.digest])}>
        <AppHost application={app} route={route} />
      </AppHostErrorBoundary>
    </AppWindow>
  )
}
