import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'

import {
  AppIcon,
  type Application,
  useApplicationRegistry,
  useApplications,
  useRegistryBlock,
} from '@/entities/application'
import { ApplicationMenu } from '@/features/application-menu'
import { Icon, IconButton, TextField, Tooltip } from '@/shared/ui'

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
  const blocked = useRegistryBlock()
  // Observe ConnectionGate's session without starting another query or storing it in the DOM.
  const client = useQueryClient()
  const subscribe = useCallback(
    (notify: () => void) => client.getQueryCache().subscribe(notify),
    [client],
  )
  const owner = useSyncExternalStore(subscribe, () => {
    const session = client.getQueryState<{ id: string; role: string }>(['session'])
    const actor = session?.data
    if (session?.status === 'success' && actor?.id && actor.role)
      return JSON.stringify([actor.id, actor.role])
  })
  const apps = applications
    .filter((app) => app.desktop)
    .sort((a, b) => Number(Boolean(b.installed)) - Number(Boolean(a.installed)))
  // Keep short grids scannable. Unmount the filter on stale or denied inventory.
  const searchable = Boolean(owner) && registry.isSuccess && apps.length > 8
  return (
    <section aria-labelledby="home-apps">
      <h2 id="home-apps" className={styles.heading}>
        Your apps
      </h2>
      {blocked ? (
        <p role="status">
          {blocked === 'denied' ? 'App list access denied.' : 'App list unavailable.'}
        </p>
      ) : (
        <Launchers key={searchable ? owner : 'grid'} apps={apps} searchable={searchable} />
      )}
      {!blocked && registry.isError && (
        <p role="status">
          {registry.data
            ? 'Showing last known apps. Could not refresh your apps.'
            : 'Could not refresh your apps.'}
        </p>
      )}
      <QueryRetry
        label="Retry apps"
        failed={registry.isError || Boolean(blocked)}
        fetching={registry.isFetching}
        retry={() => void registry.refetch()}
      />
      {registry.isPending && <p>Loading apps…</p>}
      {!blocked && registry.isSuccess && registry.data.applications.length === 0 && (
        <p className={styles.invitation}>
          No installed apps yet. <Link to="/store">Explore the Store</Link>
        </p>
      )}
    </section>
  )
}
function fold(value: string) {
  return value.normalize('NFC').toUpperCase()
}

function Launchers({ apps, searchable }: { apps: Application[]; searchable: boolean }) {
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const term = searchable ? fold(query.trim()) : ''
  const names = new Set<string>()
  const collisions = new Set<string>()
  for (const app of apps) {
    const key = fold(app.name)
    if (names.has(key)) collisions.add(key)
    names.add(key)
  }
  const matches = apps.filter((app) => fold(app.name).includes(term) || fold(app.id).includes(term))
  function clear() {
    setQuery('')
    input.current?.focus()
  }
  return (
    <>
      {searchable && (
        <div className={styles.find}>
          <TextField
            type="search"
            label="Find an app"
            ref={input}
            value={query}
            autoComplete="off"
            spellCheck={false}
            maxLength={256}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query && !event.nativeEvent.isComposing) {
                event.preventDefault()
                event.stopPropagation()
                clear()
              }
            }}
          />
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-1">
            <span role="status" className="text-body-small wrap-anywhere text-on-surface-variant">
              {!matches.length
                ? 'No matching apps'
                : term
                  ? matches.length + ' of ' + apps.length
                  : apps.length + ' apps'}
            </span>
            {query && (
              <IconButton
                label="Clear app search"
                type="button"
                onClick={clear}
                icon={<Icon name="close" className="size-5" />}
              />
            )}
          </div>
        </div>
      )}
      <nav className={styles.launchers} aria-label="Desktop applications">
        {matches.map((app) => {
          const name = collisions.has(fold(app.name)) ? app.name + ' · ' + app.id : app.name
          // A newly visible result must not trigger a lazy app asset request.
          const display = { ...app, name, iconURL: term ? undefined : app.iconURL }
          return <DesktopAppIcon key={app.id} application={display} />
        })}
      </nav>
    </>
  )
}

export function DesktopAppIcon({ application }: { application: Application }) {
  const content = (
    <>
      <AppIcon application={application} size="launcher" />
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
