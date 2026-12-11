import * as Tabs from '@radix-ui/react-tabs'
import { type KeyboardEvent, useEffect, useState } from 'react'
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
export function ContainerDetailsApp({ id }: { id: string }) {
  const query = useContainer(id)
  const { search, state } = useLocation()
  const searchParams = new URLSearchParams(search)
  const requestedTab = searchParams.get('tab') === 'logs' ? 'logs' : 'overview'
  const [tab, setTab] = useState(requestedTab)
  useEffect(() => setTab(requestedTab), [requestedTab])
  // Radix's document-level roving focus can stop at the Custom Element host.
  // Resolve the focused tab within this list in the application's Shadow DOM.
  function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    )
    const current = buttons.indexOf(event.target as HTMLButtonElement)
    if (current < 0) return
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : event.key === 'ArrowRight'
            ? (current + (rtl ? -1 : 1) + buttons.length) % buttons.length
            : event.key === 'ArrowLeft'
              ? (current + (rtl ? 1 : -1) + buttons.length) % buttons.length
              : -1
    const title = tabs[next]
    const button = buttons[next]
    if (!title || !button) return
    event.preventDefault()
    event.stopPropagation()
    button.focus()
    setTab(title.toLowerCase())
  }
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
      className={styles.back}
    >
      <Icon name="arrowBack" className="size-5" />
    </Link>
  )
  const container = query.data
  if (!container)
    return (
      <AppContent title="Container" leading={back}>
        {query.isPending ? (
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
      wrapTitle
      leading={back}
      actions={
        <StatusChip tone={containerStatusTone(container.state)}>{container.state}</StatusChip>
      }
    >
      <Tabs.Root value={tab} onValueChange={setTab}>
        <div className={styles.toolbar}>
          <Tabs.List
            className={styles.tabs}
            aria-label="Container details"
            onKeyDownCapture={navigateTabs}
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
            <ContainerOverview container={container} />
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
