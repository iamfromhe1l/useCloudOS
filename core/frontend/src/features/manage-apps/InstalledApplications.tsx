import { Dialog } from '@usecloud/ui/overlays'
import { type RefObject, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  AppIcon,
  type InstalledApplication,
  toApplication,
  TrustBadge,
  useApplicationRegistry,
  useAppMutation,
  useRegistryBlock,
} from '@/entities/application'
import { formatBytes } from '@/shared/lib'
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PillButton,
  StatusChip,
  TonalSurface,
} from '@/shared/ui'

import { AccessReview } from './AccessReview'
import { ApplicationPermissions } from './ApplicationPermissions'
export function InstalledApplications({
  adminId,
  fallback,
}: { adminId?: string; fallback?: RefObject<HTMLElement | null> } = {}) {
  const panels = useRef(new Map<string, HTMLDetailsElement>())
  const query = useApplicationRegistry()
  const block = useRegistryBlock()
  if (block === 'denied') return <ErrorState message="Registry access denied." />
  if (query.isPending) return <LoadingState />
  if (query.isError || block || !Array.isArray(query.data?.applications))
    return (
      <ErrorState message="Application registry unavailable. Current application status could not be confirmed." />
    )
  const apps = query.data.applications
  if (!apps.length)
    return (
      <EmptyState
        title="No installed applications"
        message="Install optional applications from Store."
      />
    )
  return (
    <>
      {adminId?.trim() && (
        <AccessReview
          key={adminId}
          adminId={adminId}
          fallback={fallback}
          apps={apps}
          received={
            Array.isArray(query.data.systemApplications) && Object.keys(query.data).length === 2
              ? query.dataUpdatedAt
              : 0
          }
          busy={query.fetchStatus !== 'idle'}
          read={async () => {
            const result = await query.refetch({ cancelRefetch: false })
            if (result.isSuccess)
              return { apps: result.data.applications, received: result.dataUpdatedAt }
          }}
          manage={(id) => {
            const details = panels.current.get(id)
            if (details) {
              details.open = true
              details.querySelector('summary')?.focus()
              details.scrollIntoView({ block: 'start' })
            }
          }}
        />
      )}
      <TonalSurface className="divide-y divide-outline-variant py-0">
        {apps.map((app) => (
          <ApplicationManagement
            key={app.manifest.metadata.id}
            app={app}
            panel={(node) => {
              const id = app.manifest.metadata.id
              if (node) panels.current.set(id, node)
              else panels.current.delete(id)
            }}
          />
        ))}
      </TonalSurface>
    </>
  )
}
function ApplicationManagement({
  app,
  panel,
}: {
  app: InstalledApplication
  panel: (node: HTMLDetailsElement | null) => void
}) {
  const m = app.manifest
  const mutation = useAppMutation({ refreshOnError: true })
  const [remove, setRemove] = useState(false)
  const [purge, setPurge] = useState(false)
  const changeRemovalDialog = (open: boolean) => {
    setPurge(false)
    setRemove(open)
  }
  const uninstallButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  // Headless or failed container apps have no openable interface; see docs/design/store.md.
  const manageOnly = m.runtime.type === 'container' && (app.status === 'failed' || !m.frontend)
  const action = (name: string) =>
    mutation.mutate({ path: '/api/v1/apps/' + m.metadata.id + '/' + name, method: 'POST' })
  return (
    <section className="min-w-0 space-y-3 py-4">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <AppIcon application={toApplication(app)} />
        <h3 className="min-w-0 text-title-medium font-semibold wrap-anywhere">{m.metadata.name}</h3>
        <StatusChip tone={app.status === 'failed' ? 'error' : 'neutral'}>{app.status}</StatusChip>
        <span className="text-body-small">
          {m.metadata.version} · {m.runtime.type}
        </span>
      </div>
      {m.runtime.type === 'container' && app.status === 'failed' && (
        <p className="text-body-small [overflow-wrap:anywhere] text-error">
          {app.lastError || 'Application service failed to start.'}
        </p>
      )}
      <p className="text-body-small">
        By {m.metadata.author}. Application data is retained separately from the package.
      </p>
      <TrustBadge trust={app.trust} publisher={app.publisherName} revoked={app.publisherRevoked} />
      <details ref={panel} className="space-y-3">
        <summary className="cursor-pointer text-label-large">
          Application details and permissions
        </summary>
        <p className="text-body-small">
          Runtime: {m.runtime.type}.{' '}
          {m.backend ? 'Native service supervised by systemd.' : 'No native backend service.'}
        </p>
        <p className="text-body-small">
          Data: retained independently of the package. Shared storage is never removed by uninstall.
        </p>
        <p className="text-body-small">
          Package size:{' '}
          {app.packageBytes ? formatBytes(app.packageBytes) : 'Not measured for this installation'}.
          Application-data usage is not tracked yet.
        </p>
        <ApplicationPermissions app={app} />
        <Link to="/store" className="text-primary underline">
          Check available updates in Store
        </Link>
      </details>
      <div className="flex flex-wrap items-center gap-2">
        {!manageOnly && (
          <Link
            to={'/apps/' + m.metadata.id}
            className="inline-flex min-h-11 items-center text-label-large font-semibold text-primary underline"
          >
            Open
          </Link>
        )}
        {(m.backend || m.runtime.type === 'container') && (
          <>
            <PillButton disabled={mutation.isPending} onClick={() => action('restart')}>
              Restart
            </PillButton>
            <PillButton
              disabled={mutation.isPending}
              onClick={() => action(app.status === 'running' ? 'stop' : 'start')}
            >
              {app.status === 'running' ? 'Stop' : 'Start'}
            </PillButton>
          </>
        )}
        <PillButton
          ref={uninstallButton}
          tone="danger"
          onClick={() => changeRemovalDialog(true)}
          disabled={mutation.isPending}
        >
          Uninstall
        </PillButton>
      </div>
      {mutation.isError && <ErrorState message={mutation.error.message} />}
      <Dialog.Root open={remove} onOpenChange={changeRemovalDialog}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim/60" />
          <Dialog.Content
            onOpenAutoFocus={(event) => {
              if (cancelButton.current) {
                event.preventDefault()
                cancelButton.current.focus()
              }
            }}
            onCloseAutoFocus={(event) => {
              if (uninstallButton.current) {
                event.preventDefault()
                uninstallButton.current.focus()
              }
            }}
            className="fixed top-1/2 left-1/2 z-50 max-h-[80dvh] w-[min(90vw,480px)] -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-auto rounded-shape-large bg-surface-container-high p-4 text-on-surface sm:p-6"
          >
            <Dialog.Title className="text-title-large">Remove {m.metadata.name}?</Dialog.Title>
            <Dialog.Description>
              The application service and package will be removed. Data is kept unless you
              explicitly choose deletion.
            </Dialog.Description>
            <label className="flex gap-2">
              <input type="checkbox" checked={purge} onChange={(e) => setPurge(e.target.checked)} />
              Also permanently delete application data
            </label>
            <div className="flex flex-wrap gap-2">
              <PillButton
                tone="danger"
                disabled={mutation.isPending}
                onClick={() =>
                  mutation.mutate(
                    {
                      path:
                        '/api/v1/apps/' +
                        m.metadata.id +
                        '?confirm=1' +
                        (purge ? '&purgeData=1' : ''),
                      method: 'DELETE',
                    },
                    { onSuccess: () => changeRemovalDialog(false) },
                  )
                }
              >
                Confirm removal
              </PillButton>
              <Dialog.Close asChild>
                <PillButton ref={cancelButton} tone="quiet">
                  Cancel
                </PillButton>
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  )
}
