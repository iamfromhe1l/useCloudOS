import { type Permission, permissionMetadata } from '@usecloud/manifest'

import { type InstalledApplication, useAppMutation } from '@/entities/application'
import { ErrorState } from '@/shared/ui'
import { Switch } from '@/shared/ui/selection'

import { validGrants } from './access'
export function ApplicationPermissions({ app }: { app: InstalledApplication }) {
  const mutation = useAppMutation()
  if (!validGrants(app)) return <ErrorState message="Permission data unavailable." />
  return (
    <section className="space-y-2">
      <h4 className="text-title-small">Permissions</h4>
      {app.manifest.permissions.map((id: Permission) => (
        <div
          key={id}
          className="grid min-w-0 gap-2 border-b border-outline-variant py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
        >
          <div className="min-w-0">
            <p className="text-body-medium wrap-anywhere">
              {permissionMetadata[id].title} ({permissionMetadata[id].risk} risk)
            </p>
            <p className="text-body-small wrap-anywhere text-on-surface-variant">{id}</p>
          </div>
          <Switch
            label={permissionMetadata[id].title + ' (' + permissionMetadata[id].risk + ' risk)'}
            checked={app.grants.includes(id)}
            disabled={mutation.isPending}
            onCheckedChange={(granted) =>
              mutation.mutate({
                path: '/api/v1/apps/' + app.manifest.metadata.id + '/permissions/' + id,
                method: 'PUT',
                body: JSON.stringify({ granted }),
              })
            }
          />
        </div>
      ))}
      {mutation.isError && <ErrorState message={mutation.error.message} />}
      <p className="text-body-small">
        Revocation applies immediately at the gateway and restarts the service to remove OS-level
        grants. Shared user files are never application data.
      </p>
    </section>
  )
}
