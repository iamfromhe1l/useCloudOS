import { useCallback, useEffect, useRef, useState } from 'react'

import { useApplicationRegistry, useRegistryBlock } from '@/entities/application'
import { formatBytes } from '@/shared/lib'
import { Icon, PillButton, StatusChip, TonalSurface } from '@/shared/ui'

import { runtimeReview } from './runtimeRows'

export function RuntimeReview() {
  const registry = useApplicationRegistry({ observeOnly: true })
  const block = useRegistryBlock()
  const refresh = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const button = refresh.current
    if (!button || typeof ResizeObserver === 'undefined') return
    // Enlarging text can switch Settings to horizontal navigation and shrink the pane.
    const observer = new ResizeObserver(() => {
      if (document.activeElement === button)
        button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
    observer.observe(button)
    const region = button.closest('[role="region"]')
    if (region) observer.observe(region)
    return () => observer.disconnect()
  }, [])
  const onRemove = useCallback(
    (node: HTMLDivElement | null) => () => {
      if (node?.contains(document.activeElement)) refresh.current?.focus()
    },
    [],
  )
  const [filter, setFilter] = useState('All')
  const [now, setNow] = useState(Date.now)
  const received = registry.dataUpdatedAt
  useEffect(() => {
    const tick = () => setNow(Date.now())
    tick()
    const timer = setInterval(tick, 5000)
    return () => clearInterval(timer)
  }, [received])
  const apps = registry.data?.applications
  const result = !block && Array.isArray(apps) ? runtimeReview(apps) : undefined
  const busy = registry.fetchStatus === 'fetching'
  const current =
    result &&
    registry.isSuccess &&
    registry.fetchStatus === 'idle' &&
    received > 0 &&
    now - received < 60000 &&
    now >= received
  const label =
    block === 'denied'
      ? 'Registry access denied'
      : block
        ? 'Access unconfirmed'
        : busy
          ? 'Checking registry…'
          : registry.isPaused
            ? 'Paused'
            : !result
              ? 'Registry unavailable'
              : current
                ? 'Latest read'
                : 'Last known'
  const missing = result?.rows.filter((row) => !row.bytes).length
  const groups = [
    { name: 'All', rows: result?.rows },
    { name: 'Review', rows: result?.rows.filter((row) => row.review) },
    { name: 'Size unknown', rows: result?.rows.filter((row) => !row.bytes) },
  ]
  const visible = groups.find((group) => group.name === filter)?.rows
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="status" className="flex flex-wrap items-center gap-2 text-body-small">
          <StatusChip tone={current ? 'info' : 'warning'}>{label}</StatusChip>
          {result && received > 0 && <span>Received {new Date(received).toLocaleString()}</span>}
        </div>
        <PillButton
          ref={refresh}
          className="scroll-my-2"
          tone="primary"
          aria-disabled={busy || registry.isPaused}
          onClick={() => {
            if (!busy && !registry.isPaused) void registry.refetch({ cancelRefetch: false })
          }}
        >
          <Icon name="refresh" className="size-5" />
          Refresh
        </PillButton>
      </div>
      {result && (
        <>
          {!current && (
            <p className="text-body-small text-on-surface-variant">
              {registry.isError ? 'Refresh failed. ' : ''}Last known results only. Current state
              unknown.
            </p>
          )}
          {result.skipped > 0 && (
            <StatusChip tone="warning">
              Partial · {result.skipped} unverified entries hidden
            </StatusChip>
          )}
          {result.rows.length > 0 ? (
            <>
              <div
                ref={onRemove}
                role="group"
                aria-label="Filter apps"
                className="flex flex-wrap gap-1"
              >
                {groups.map((group) => (
                  <PillButton
                    key={group.name}
                    shape="pill"
                    tone="quiet"
                    aria-pressed={filter === group.name}
                    className="aria-pressed:bg-secondary-container aria-pressed:text-on-secondary-container"
                    onClick={() => setFilter(group.name)}
                  >
                    {group.name} · {group.rows?.length}
                  </PillButton>
                ))}
              </div>
              <TonalSurface className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-title-medium">Runtime &amp; package</h3>
                  <span className="text-body-small text-on-surface-variant">
                    Package sizes · {result.rows.length - (missing ?? 0)}/{result.rows.length}
                  </span>
                </div>
                <ul className="divide-y divide-outline-variant">
                  {visible?.map((row) => (
                    <li
                      key={row.key}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 wrap-anywhere"
                    >
                      <div className="min-w-0 grow basis-40">
                        <p className="text-title-small">{row.name}</p>
                        <p className="text-body-small text-on-surface-variant">
                          {row.id} · {row.version} · {row.runtime}
                        </p>
                      </div>
                      <div className="flex min-w-0 grow basis-52 flex-wrap items-center justify-between gap-2 text-body-small">
                        <StatusChip
                          tone={
                            !current
                              ? 'neutral'
                              : row.status === 'Trust blocked' || row.status === 'Check failed'
                                ? 'error'
                                : row.review
                                  ? 'warning'
                                  : 'neutral'
                          }
                        >
                          {!current && 'Last · '}
                          {row.status}
                        </StatusChip>
                        {row.bytes ? formatBytes(row.bytes) : 'Size unknown'}
                      </div>
                    </li>
                  ))}
                </ul>
                {!visible?.length && <p role="status">No matches. Select All.</p>}
              </TonalSurface>
              <p className="text-body-small text-on-surface-variant">
                Package sizes exclude app data. CPU and memory per app are unavailable.
              </p>
              <div ref={onRemove}>
                <details className="text-body-small">
                  <summary className="cursor-pointer py-3 text-label-large">
                    How to review a result
                  </summary>
                  <p>
                    Running does not guarantee service health. Ready can mean a launcher only. A
                    failed check can also mean the runtime is unreachable.
                  </p>
                  <p className="mt-2">
                    Return to Apps to inspect permissions and publisher trust before taking action.
                  </p>
                </details>
              </div>
            </>
          ) : (
            !result.skipped && <p>{current ? 'No installed apps.' : 'No confirmed list.'}</p>
          )}
        </>
      )}
    </>
  )
}
