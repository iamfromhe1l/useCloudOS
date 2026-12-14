import { useRef } from 'react'
import { Link } from 'react-router-dom'

import { containerStatusTone, useContainers } from '@/entities/container'
import {
  ContainerFilters,
  ContainerSearch,
  ContainerSort,
  discoveryToSearchParams,
  displayName,
  useContainerDiscovery,
} from '@/features/container-discovery'
import { Icon, LoadingState, PillButton, RetryAction, StatusChip } from '@/shared/ui'

import styles from './ContainersApp.module.css'

export function useContainerNavigator(selected: string, enabled: boolean) {
  const inventory = useContainers(enabled)
  const search = useRef<HTMLInputElement>(null)
  const { conditions, visible, hasConditions, setQuery, setFilter, setSort, reset } =
    useContainerDiscovery(inventory.data?.containers ?? [])
  const navigation = (
    <div className={styles.destinationRail}>
      <nav className={styles.navigator} aria-label="Container views">
        <Link
          to={{ pathname: '/containers', search: discoveryToSearchParams(conditions).toString() }}
          state={{ focus: selected, discovery: conditions }}
        >
          <Icon name="deployedCode" className="size-5" />
          <span>Inventory</span>
        </Link>
        <Link
          to={{
            pathname: '/containers/compose-preview',
            search: discoveryToSearchParams(conditions).toString(),
          }}
        >
          <Icon name="deployedCode" className="size-5" />
          <span>Compose preview</span>
        </Link>
      </nav>
      {inventory.data && (
        <div className={styles.destinationContext}>
          <p className="text-label-medium text-on-surface-variant">
            {inventory.isError ? 'Last loaded inventory' : 'Inventory'}
          </p>
          <p className="text-body-medium font-semibold">
            {inventory.data.containers.length}{' '}
            {inventory.data.containers.length === 1 ? 'container' : 'containers'}
          </p>
        </div>
      )}
    </div>
  )
  const list = (
    <nav aria-label="Container inventory" className={styles.navigator}>
      <h2>Inventory</h2>
      <ContainerSearch
        compact
        value={conditions.query}
        onChange={(value) => {
          setQuery(value)
          if (!value) search.current?.focus()
        }}
        inputRef={search}
      />
      <ContainerFilters value={conditions.filter} onChange={setFilter} />
      <ContainerSort value={conditions.sort} onChange={setSort} />
      {inventory.isPending && <LoadingState />}
      {inventory.isError && (
        <div role="alert">
          {inventory.data
            ? 'Showing the last loaded container list.'
            : 'Unable to load containers.'}
          <RetryAction onRetry={() => void inventory.refetch()} />
        </div>
      )}
      {inventory.data && !visible.length && (
        <p>
          {inventory.data.containers.length
            ? inventory.isError
              ? 'No matches in the last loaded list'
              : 'No matches'
            : inventory.isError
              ? 'Last loaded list is empty'
              : 'No containers found'}
        </p>
      )}
      {hasConditions && (
        <PillButton
          tone="quiet"
          onClick={() => {
            reset()
            search.current?.focus()
          }}
        >
          Reset all
        </PillButton>
      )}
      <ul>
        {visible.map((container) => (
          <li key={container.id}>
            <Link
              aria-current={container.id === selected ? 'page' : undefined}
              to={{
                pathname: '/containers/' + encodeURIComponent(container.id),
                search: discoveryToSearchParams(conditions).toString(),
              }}
              state={{ focus: container.id, discovery: conditions }}
            >
              <Icon name="deployedCode" className="size-5 shrink-0" />
              <span>
                {displayName(container)}
                <small>{container.image}</small>
              </span>
              <StatusChip tone={containerStatusTone(container.state)}>{container.state}</StatusChip>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
  return { navigation, list }
}
