import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { ContainerItem, useContainers } from '@/entities/container'
import {
  type ContainerDiscovery,
  ContainerFilters,
  ContainerSearch,
  ContainerSort,
  useContainerDiscovery,
} from '@/features/container-discovery'
import { ContainerActions } from '@/features/container-lifecycle'
import { ApiError } from '@/shared/api'
import { EmptyState, ErrorState, Icon, LoadingState, PillButton, RetryAction } from '@/shared/ui'
import { AppContent } from '@/shared/ui/AppContent'

import styles from './ContainersApp.module.css'
const emptyContainers: never[] = []
export function ContainersApp() {
  const query = useContainers()
  const location = useLocation()
  const initial = (location.state as { discovery?: ContainerDiscovery } | null)?.discovery
  const containers = query.data?.containers ?? emptyContainers
  const { conditions, visible, hasConditions, setQuery, setFilter, setSort, reset } =
    useContainerDiscovery(containers, initial)
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (initial?.query) searchRef.current?.focus()
  }, [initial])
  const unavailable = query.error instanceof ApiError && query.error.code === 'DOCKER_UNAVAILABLE'
  const errorTitle = unavailable ? 'Docker is unavailable' : 'Unable to load containers'
  const errorMessage = unavailable ? 'Docker is unavailable.' : 'Failed to load containers.'
  const total = containers.length
  const subtitle = query.data
    ? hasConditions
      ? 'Showing ' + visible.length + ' of ' + total + ' containers'
      : total + (total === 1 ? ' container' : ' containers') + ' on Docker Engine'
    : 'Docker Engine'
  const refresh = (
    <PillButton
      iconOnly
      tone="quiet"
      aria-label="Refresh containers"
      aria-busy={query.isFetching}
      onClick={() => void query.refetch()}
      icon={<Icon name="refresh" className="size-5" />}
    />
  )
  return (
    <AppContent subtitle={subtitle} actions={refresh}>
      <div className={styles.toolbar}>
        <ContainerSearch value={conditions.query} onChange={setQuery} inputRef={searchRef} />
        <ContainerFilters value={conditions.filter} onChange={setFilter} />
        <ContainerSort value={conditions.sort} onChange={setSort} />
        {hasConditions && (
          <PillButton tone="quiet" onClick={reset}>
            Reset
          </PillButton>
        )}
      </div>
      <div className={styles.content}>
        {query.isPending && <LoadingState />}
        {query.isError && !query.data && (
          <ErrorState
            title={errorTitle}
            message={errorMessage}
            action={<RetryAction onRetry={() => void query.refetch()} />}
          />
        )}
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
        {query.data && !total && (
          <EmptyState
            title="No containers found"
            message="Containers created in the VM will appear here."
          />
        )}
        {query.data && total > 0 && !visible.length && (
          <EmptyState
            title="No matches"
            message="No containers match the current search and filters."
            action={
              <PillButton tone="quiet" onClick={reset}>
                Reset filters
              </PillButton>
            }
          />
        )}
        <div className={styles.list} aria-busy={query.isFetching}>
          {visible.map((container) => (
            <ContainerListItem key={container.id} container={container} conditions={conditions} />
          ))}
        </div>
      </div>
    </AppContent>
  )
}
function ContainerListItem({
  container,
  conditions,
}: {
  container: import('@/entities/container').ContainerSummary
  conditions: ContainerDiscovery
}) {
  const name = container.name || container.id.slice(0, 12)
  const actions = (
    <div className={styles.actions}>
      <Link
        to={'/containers/' + encodeURIComponent(container.id)}
        state={{ discovery: conditions }}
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
      navigationState={{ discovery: conditions }}
    >
      {(controls) => (
        <ContainerItem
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
