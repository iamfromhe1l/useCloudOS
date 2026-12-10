import { Link } from 'react-router-dom'

import {
  AppIcon,
  type Application,
  useApplicationRegistry,
  useApplications,
} from '@/entities/application'
import { ApplicationMenu } from '@/features/application-menu'
import { Tooltip } from '@/shared/ui'

import styles from './Desktop.module.css'
import { QueryRetry } from './QueryRetry'
export function DesktopGrid({
  server,
  resources,
  storage,
  docker,
  system,
}: Record<'server' | 'resources' | 'storage' | 'docker' | 'system', React.ReactNode>) {
  return (
    <section className={styles.grid} aria-label="System widgets">
      <div className={styles.server}>{server}</div>
      <div className={styles.resources}>{resources}</div>
      <div className={styles.storage}>{storage}</div>
      <div className={styles.docker}>{docker}</div>
      <div className={styles.system}>{system}</div>
    </section>
  )
}
export function DesktopApplications() {
  const applications = useApplications()
  const registry = useApplicationRegistry()
  return (
    <section aria-labelledby="home-apps">
      <h2 id="home-apps" className={styles.heading}>
        Your apps
      </h2>
      <nav className={styles.launchers} aria-label="Desktop applications">
        {applications
          .filter((app) => app.desktop)
          .sort((a, b) => Number(Boolean(b.installed)) - Number(Boolean(a.installed)))
          .map((app) => (
            <DesktopAppIcon key={app.id} application={app} />
          ))}
      </nav>
      {registry.isError && (
        <p role="status">
          {registry.data
            ? 'Showing last known apps. Could not refresh your apps.'
            : 'Could not refresh your apps.'}
        </p>
      )}
      <QueryRetry
        label="Retry apps"
        failed={registry.isError}
        fetching={registry.isFetching}
        retry={() => void registry.refetch()}
      />
      {registry.isPending && <p>Loading apps…</p>}
      {registry.isSuccess && registry.data.applications.length === 0 && (
        <div className={styles.invitation}>
          <h3 className="font-semibold">No installed apps yet</h3>
          <p className="mt-1 text-body-small">
            Home and Settings are ready to use. Add apps when you need them, such as file management
            or backups.
          </p>
          <Link className="mt-2 inline-flex min-h-11 items-center font-semibold" to="/store">
            Explore the Store
          </Link>
        </div>
      )}
    </section>
  )
}
export function DesktopAppIcon({ application }: { application: Application }) {
  const content = (
    <>
      <AppIcon application={application} />
      <span>{application.name}</span>
      {application.availability === 'soon' && <small>Soon</small>}
    </>
  )
  const label = application.name + (application.availability === 'soon' ? ' · coming later' : '')
  return (
    <ApplicationMenu application={application}>
      <Tooltip label={label}>
        {application.route ? (
          <Link to={application.route} className={styles.launcher}>
            {content}
          </Link>
        ) : (
          <button type="button" aria-disabled="true" className={styles.launcher}>
            {content}
          </button>
        )}
      </Tooltip>
    </ApplicationMenu>
  )
}
export function Desktop({ children }: React.PropsWithChildren) {
  return <div className={styles.desktop}>{children}</div>
}
