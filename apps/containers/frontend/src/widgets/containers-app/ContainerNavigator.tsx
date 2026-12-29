import { useRef } from 'react'
import { Link } from 'react-router-dom'

import { containerStatusTone, useContainers } from '@/entities/container'
import {
  discoveryToSearchParams,
  displayName,
  useContainerDiscovery,
} from '@/features/container-discovery'
import { Icon, LoadingState, RetryAction, StatusChip } from '@/shared/ui'

import styles from './ContainersApp.module.css'
import { DiscoveryBar } from './DiscoveryBar'

export function useContainerNavigator(selected: string, enabled: boolean) {
  const inventory = useContainers(enabled)
  const search = useRef<HTMLInputElement>(null)
  const discovery = useContainerDiscovery(inventory.data?.containers ?? [])
  const { conditions, visible, hasConditions } = discovery
  const saved = inventory.isError || inventory.isPaused || inventory.isFetching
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
            {saved ? 'Last loaded inventory' : 'Inventory'}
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
      {inventory.isFetching && inventory.data && (
        <p className="text-body-small">Refreshing · Last loaded inventory</p>
      )}
      <DiscoveryBar discovery={discovery} search={search} sidebar />
      {inventory.isPaused && (
        <p role="status">
          Offline. {inventory.data ? 'Last loaded inventory.' : 'Inventory unavailable.'}
        </p>
      )}
      {inventory.isPending && !inventory.isPaused && <LoadingState />}
      {inventory.isError && (
        <div role="alert">
          {inventory.data
            ? 'Showing the last loaded container list.'
            : 'Unable to load containers.'}
          <RetryAction onRetry={() => void inventory.refetch()} />
        </div>
      )}
      {inventory.data && !visible.length && (
        <p>{hasConditions ? 'No matches' : 'No containers found'}</p>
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
              <StatusChip tone={saved ? 'neutral' : containerStatusTone(container.state)}>
                {container.state || 'Unknown'}
              </StatusChip>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
  return { navigation, list }
}
