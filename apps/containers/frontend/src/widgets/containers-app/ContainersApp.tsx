import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { ContainerItem, useContainers } from '@/entities/container'
import {
  discoveryToSearchParams,
  readContainerNavigationState,
  stateGroup,
  useContainerDiscovery,
} from '@/features/container-discovery'
import { ContainerActions } from '@/features/container-lifecycle'
import { PublishedPorts } from '@/features/published-ports'
import { ApiError } from '@/shared/api'
import {
  EmptyState,
  ErrorState,
  ExpressiveSurface,
  Icon,
  LoadingState,
  PillButton,
  RetryAction,
} from '@/shared/ui'
import { AppContent } from '@/shared/ui/AppContent'

import styles from './ContainersApp.module.css'
import { DiscoveryBar } from './DiscoveryBar'
const emptyContainers: never[] = []
export function ContainersApp({ canRead = false }: { canRead?: boolean } = {}) {
  const query = useContainers()
  const location = useLocation()
  // Capture the route state once at mount: returning from details carries the
  // activated container id so focus can be restored to it. Conditions live in
  // the route's search, so they are restored by the router, not from state.
  const [navState] = useState(() => readContainerNavigationState(location.state))
  const containers = query.data?.containers ?? emptyContainers
  const discovery = useContainerDiscovery(containers)
  const { conditions, visible, hasConditions, reset } = discovery
  const saved = query.isError || query.isPaused || query.isFetching
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const focusRestored = useRef(false)

  // Clear search and both reset controls unmount as soon as the conditions are
  // gone, so keyboard activation would drop focus to the body. Return it to the
  // search field instead.
  const resetAndFocus = () => {
    reset()
    searchRef.current?.focus()
  }
  // Restore focus when returning from details: the activated container if it is
  // still visible, otherwise the search field. Runs once per mount. The shell
  // focuses <main> on every route change and that effect can run after this one,
  // stealing focus. A focusin listener re-asserts focus if it lands on the
  // shell's main or the body, then removes itself so later focus changes are
  // untouched. The listener is a no-op in isolated renders without the shell.
  useEffect(() => {
    if (focusRestored.current || !navState?.focus || query.isPending) return
    focusRestored.current = true
    const target = navState.focus
    const restore = () => {
      const link = listRef.current?.querySelector<HTMLElement>(
        '[data-container-id="' + CSS.escape(target) + '"]',
      )
      const element = link ?? searchRef.current
      element?.focus()
    }
    restore()
    const onFocusIn = (event: FocusEvent) => {
      const active = event.target as HTMLElement | null
      if (!active || (active.id !== 'main-content' && active !== document.body)) return
      restore()
      document.removeEventListener('focusin', onFocusIn)
    }
    document.addEventListener('focusin', onFocusIn)
    const stop = window.setTimeout(() => document.removeEventListener('focusin', onFocusIn), 2000)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      window.clearTimeout(stop)
    }
  }, [navState, visible, query.isPending])

  const unavailable = query.error instanceof ApiError && query.error.code === 'DOCKER_UNAVAILABLE'
  const errorTitle = unavailable ? 'Docker is unavailable' : 'Unable to load containers'
  const errorMessage = unavailable ? 'Docker is unavailable.' : 'Failed to load containers.'
  const total = containers.length
  const counts = { running: 0, stopped: 0, other: 0 }
  for (const item of containers) counts[stateGroup(item.state)]++
  const subtitle = query.data
    ? hasConditions
      ? 'Showing ' + visible.length + ' of ' + total + ' containers'
      : total + (total === 1 ? ' container' : ' containers') + ' on Docker Engine'
    : 'Docker Engine'
  const refreshRef = useRef<HTMLButtonElement>(null)
  const refocus = () => refreshRef.current?.focus()
  const refresh = (
    <PillButton
      iconOnly
      tone="quiet"
      ref={refreshRef}
      aria-label="Refresh containers"
      aria-busy={query.isFetching}
      onClick={() => void query.refetch()}
      icon={<Icon name="refresh" className="size-5" />}
    />
  )
  return (
    <AppContent
      subtitle={query.data && saved ? 'Last loaded · ' + subtitle : subtitle}
      subtitleLive
      actions={
        <>
          {refresh}
          {canRead && !saved && (
            <PublishedPorts fallback={refocus} key={query.dataUpdatedAt} items={containers} />
          )}
          <Link
            to={{ pathname: '/containers/compose-preview', search: location.search }}
            className="inline-flex min-h-11 items-center justify-center rounded-shape-control bg-secondary-container px-4 text-label-large font-semibold text-on-secondary-container focus-visible:outline-2 focus-visible:outline-primary"
          >
            Compose preview
          </Link>
        </>
      }
    >
      {query.isError && query.data && (
        <ErrorState
          title={unavailable ? 'Docker is unavailable' : 'Refresh failed'}
          message={
            unavailable
              ? 'Docker is unavailable. Showing the last loaded list.'
              : 'Showing the last loaded container list.'
          }
          action={<RetryAction onRetry={() => void query.refetch()} />}
        />
      )}
      {query.data && (
        <div className={styles.reading}>
          <span>
            {query.isPaused
              ? 'Offline · Saved list'
              : query.isError
                ? 'Last successful read'
                : query.isFetching
                  ? 'Refreshing · Last read'
                  : 'Inventory read'}
          </span>
          {query.dataUpdatedAt > 0 && (
            <time dateTime={new Date(query.dataUpdatedAt).toISOString()}>
              {new Date(query.dataUpdatedAt).toLocaleTimeString()}
            </time>
          )}
        </div>
      )}
      {query.data && total > 0 && (
        <section aria-label="Container states" className={styles.summary} data-saved={saved}>
          <ExpressiveSurface
            shape="callout"
            tone={saved || !counts.running ? 'neutral' : 'primary'}
          >
            <strong>{counts.running}</strong> Running
          </ExpressiveSurface>
          <div>
            <strong>{counts.stopped}</strong> Stopped
          </div>
          <div>
            <strong>{counts.other}</strong> Other
          </div>
        </section>
      )}
      <DiscoveryBar discovery={discovery} search={searchRef} />
      <div className={styles.content}>
        {query.isPending &&
          (query.isPaused ? (
            <p role="status">Offline. Inventory unavailable.</p>
          ) : (
            <LoadingState />
          ))}
        {query.isError && !query.data && (
          <ErrorState
            title={errorTitle}
            message={errorMessage}
            action={<RetryAction onRetry={() => void query.refetch()} />}
          />
        )}
        {query.data && !total && (
          <EmptyState
            title="No containers found"
            message="Containers on this device will appear here."
          />
        )}
        {query.data && total > 0 && !visible.length && (
          <EmptyState
            title="No matches"
            message="No containers match the current search and filters."
            action={
              <PillButton tone="quiet" onClick={resetAndFocus}>
                Reset all
              </PillButton>
            }
          />
        )}
        <div className={styles.list} ref={listRef} aria-busy={query.isFetching}>
          {visible.map((container) => (
            <ContainerListItem
              key={container.id}
              container={container}
              saved={saved}
              conditions={conditions}
            />
          ))}
        </div>
      </div>
    </AppContent>
  )
}
function ContainerListItem({
  container,
  conditions,
  saved,
}: {
  saved: boolean
  container: import('@/entities/container').ContainerSummary
  conditions: import('@/features/container-discovery').ContainerDiscovery
}) {
  const name = container.name || container.id.slice(0, 12)
  // The activated container id and the current discovery conditions travel with
  // the navigation so returning from details can restore focus and conditions.
  // Conditions also live in the route search for browser Back/Forward, and are
  // carried in the details URL so the Back control can rebuild the list URL from
  // the URL alone; history state is lost when the shell replays Back/Forward.
  const navigationState = { focus: container.id, discovery: conditions }
  const detailsSearch = discoveryToSearchParams(conditions).toString()
  const actions = (
    <div className={styles.actions}>
      <Link
        to={
          '/containers/' +
          encodeURIComponent(container.id) +
          (detailsSearch ? '?' + detailsSearch : '')
        }
        state={navigationState}
        aria-label={'View details for ' + name}
        className={styles.details}
      >
        <Icon name="arrowBack" className="size-5 rotate-180" />
      </Link>
    </div>
  )
  return (
    <ContainerActions
      id={container.id}
      name={name}
      state={container.state}
      navigationState={navigationState}
    >
      {(controls) => (
        <ContainerItem
          saved={saved}
          container={container}
          actions={
            <>
              {controls}
              {actions}
            </>
          }
        />
      )}
    </ContainerActions>
  )
}
