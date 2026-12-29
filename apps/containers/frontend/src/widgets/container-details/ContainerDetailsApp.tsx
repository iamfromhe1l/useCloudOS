import * as Tabs from '@radix-ui/react-tabs'
import { type ReactNode, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { containerStatusTone, useContainer } from '@/entities/container'
import {
  defaultDiscovery,
  discoveryFromSearchParams,
  discoveryToSearchParams,
  hasDiscoveryParams,
  readContainerNavigationState,
} from '@/features/container-discovery'
import { ContainerActions } from '@/features/container-lifecycle'
import { ErrorState, Icon, LoadingState, RetryAction, StatusChip } from '@/shared/ui'
import { AppContent } from '@/shared/ui/AppContent'

import styles from './ContainerDetails.module.css'
import { ContainerLogsView } from './ContainerLogsView'
import { ContainerOverview, ContainerPorts } from './ContainerOverview'
import { ContainerStatsView } from './ContainerStatsView'
const tabs = ['Overview', 'Stats', 'Ports', 'Logs'] as const
export function ContainerDetailsApp({
  id,
  wide = false,
  startSidebar,
  navigationSidebar,
}: {
  id: string
  wide?: boolean
  startSidebar?: ReactNode
  navigationSidebar?: ReactNode
}) {
  const query = useContainer(id)
  const { search, state } = useLocation()
  const searchParams = new URLSearchParams(search)
  const requestedTab = searchParams.get('tab') === 'logs' ? 'logs' : 'overview'
  const [tab, setTab] = useState(requestedTab)
  useEffect(() => setTab(requestedTab), [id, requestedTab])
  // The list passes its discovery conditions and the activated container id so
  // the Back control can restore both the conditions and the focus. Conditions
  // also travel in the details URL, which the host preserves across browser
  // Back/Forward; history state alone is dropped when the shell replays those
  // navigations, so prefer the URL and fall back to the carried state.
  const navState = readContainerNavigationState(state)
  const discovery = hasDiscoveryParams(searchParams)
    ? discoveryFromSearchParams(searchParams)
    : (navState?.discovery ?? defaultDiscovery)
  const back = (
    <Link
      to={{ pathname: '/containers', search: discoveryToSearchParams(discovery).toString() }}
      state={navState?.focus ? { focus: navState.focus } : undefined}
      aria-label="Back to containers"
      data-inventory-back
      className={styles.back}
    >
      <Icon name="arrowBack" className="size-5" />
    </Link>
  )
  const container = query.data
  const saved = query.isError || query.isPaused || query.isFetching
  if (!container)
    return (
      <AppContent
        title="Container"
        leading={back}
        split={wide}
        startSidebar={startSidebar}
        navigationSidebar={navigationSidebar}
      >
        {query.isPaused ? (
          <p role="status">Offline. Details unavailable.</p>
        ) : query.isPending ? (
          <LoadingState message="Loading container..." />
        ) : (
          <ErrorState
            message="Failed to load container details."
            action={<RetryAction onRetry={() => void query.refetch()} />}
          />
        )}
      </AppContent>
    )
  const name = container.name || container.id.slice(0, 12)
  return (
    <AppContent
      title={name}
      subtitle={container.image}
      split={wide}
      startSidebar={startSidebar}
      navigationSidebar={navigationSidebar}
      leading={back}
      actions={
        <StatusChip tone={saved ? 'neutral' : containerStatusTone(container.state)}>
          {container.state || 'Unknown'}
        </StatusChip>
      }
    >
      {saved && !query.isError && (
        <p role="status" className="text-body-small">
          {query.isPaused
            ? 'Offline · Last known container state'
            : 'Refreshing · Last known container state'}
        </p>
      )}
      {query.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 p-3 text-error">
          Unable to refresh. Showing the last known container state.
          <RetryAction onRetry={() => void query.refetch()} />
        </div>
      )}
      <Tabs.Root key={id} value={tab} onValueChange={setTab}>
        <div className={styles.toolbar}>
          <Tabs.List
            className={styles.tabs}
            aria-label="Container details"
            onKeyDownCapture={(event) => {
              // Radix roving focus uses document.activeElement, which is the host inside a shadow root.
              const triggers = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
              )
              const index = triggers.indexOf(event.target as HTMLButtonElement)
              if (index < 0) return
              const next = {
                Home: 0,
                End: triggers.length - 1,
                ArrowRight: (index + 1) % triggers.length,
                ArrowLeft: (index - 1 + triggers.length) % triggers.length,
              }[event.key]
              if (next === undefined) return
              event.preventDefault()
              event.stopPropagation()
              triggers[next]?.focus()
            }}
          >
            {tabs.map((title) => (
              <Tabs.Trigger className={styles.tab} value={title.toLowerCase()} key={title}>
                {title}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <ContainerActions
            id={id}
            name={name}
            state={container.state}
            navigationState={navState ?? undefined}
          />
        </div>
        <div className={styles.content}>
          <Tabs.Content value="overview">
            {wide && (
              <div className={styles.resources}>
                <h3>Resource usage</h3>
                <ContainerStatsView id={id} />
              </div>
            )}
            <ContainerOverview container={container} />
            {wide && (
              <div className={styles.resources}>
                <h3>Published ports</h3>
                <ContainerPorts container={container} />
              </div>
            )}
          </Tabs.Content>
          <Tabs.Content value="stats">
            <ContainerStatsView id={id} />
          </Tabs.Content>
          <Tabs.Content value="ports">
            <ContainerPorts container={container} />
          </Tabs.Content>
          <Tabs.Content value="logs">
            <ContainerLogsView id={id} />
          </Tabs.Content>
        </div>
      </Tabs.Root>
    </AppContent>
  )
}
