import { useLocation, useParams } from 'react-router-dom'

import { AppWindow, useApplication, useApplicationRegistry } from '@/entities/application'
import { LoadingState } from '@/shared/ui'
import { AppHost, AppHostErrorBoundary, ApplicationRecovery } from '@/widgets/app-host'
export function ApplicationPage() {
  const params = useParams()
  const { search } = useLocation()
  const registry = useApplicationRegistry()
  const app = useApplication(params.appId ?? '')
  const route = (params['*'] ? '/' + params['*'] : '/') + search
  // Keep the window's registry observers mounted across failures. Mounting
  // a new observer on each error would restart the failed initial read.
  if (registry.isPending && !registry.isFetched)
    return (
      <AppWindow appId="home" title="Opening application">
        <LoadingState />
      </AppWindow>
    )
  if (!app?.installed)
    return (
      <AppWindow appId="home" title="Application unavailable">
        <ApplicationRecovery
          key={params.appId}
          kind={!registry.isSuccess || registry.fetchStatus !== 'idle' ? 'registry' : 'absent'}
        />
      </AppWindow>
    )
  return (
    <AppWindow appId={app.id}>
      <AppHostErrorBoundary
        key={JSON.stringify([
          app.id,
          app.installed.manifest.metadata.version,
          app.installed.digest,
        ])}
      >
        <AppHost application={app.installed} route={route} />
      </AppHostErrorBoundary>
    </AppWindow>
  )
}
