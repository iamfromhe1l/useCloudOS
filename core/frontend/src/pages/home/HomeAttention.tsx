import { useQuery } from '@tanstack/react-query'
import { type RefObject, useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

import { useApplicationRegistry } from '@/entities/application'
import { request } from '@/shared/api'
import { buttonClassName, Icon, TonalSurface } from '@/shared/ui'

/** A presentation threshold, not a quota, a disk-health check, or an alerting policy. */
const lowSpaceFraction = 0.1

export function HomeAttention({
  readOnly,
  availableFraction,
  fallback,
}: {
  readOnly: boolean
  availableFraction?: number
  fallback: RefObject<HTMLHeadingElement | null>
}) {
  const focusedAction = useRef<HTMLAnchorElement | null>(null)
  const registry = useApplicationRegistry({ observeOnly: true })
  // SessionGate owns the session cache. Do not fetch an additional identity or
  // show administrative information when the current role is unconfirmed.
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => request<{ id: string; role: string }>('/api/v1/session'),
    enabled: false,
  })
  const admin = session.isSuccess && session.fetchStatus === 'idle' && session.data.role === 'admin'
  const lowSpace = availableFraction !== undefined && availableFraction <= lowSpaceFraction
  const failedApps =
    admin && registry.isSuccess && registry.fetchStatus === 'idle'
      ? registry.data.applications.filter((app) => app.status === 'failed').length
      : 0
  // A refresh can remove the focused warning even if the whole section
  // disappears. Only restore focus when that action was removed and nothing
  // else owns focus; the overview heading is always present.
  useLayoutEffect(() => {
    const previous = focusedAction.current
    if (!previous || previous.isConnected) return
    focusedAction.current = null
    if (document.activeElement === document.body) fallback.current?.focus()
  })
  if (!readOnly && !lowSpace && !failedApps) return null

  return (
    <TonalSurface
      role="region"
      aria-labelledby="home-attention"
      onFocusCapture={(event) => {
        focusedAction.current = event.target instanceof HTMLAnchorElement ? event.target : null
      }}
      onBlurCapture={() => {
        focusedAction.current = null
      }}
      className="col-span-full space-y-3 border border-outline-variant"
    >
      <h3 id="home-attention" className="flex items-center gap-2 text-title-large font-semibold">
        <Icon name="info" className="size-6 shrink-0" />
        What needs attention
      </h3>
      <ul className="space-y-2">
        {(readOnly || lowSpace) && (
          <li className="flex flex-wrap items-center justify-between gap-3 rounded-shape-medium bg-surface-container-high p-3">
            <div className="min-w-0">
              {readOnly && <p className="font-semibold text-warning">/data is read-only</p>}
              {lowSpace && (
                <>
                  <p className="font-semibold text-warning">Data storage is running low</p>
                  <p className="text-body-small">
                    10% or less is available. Review your available space.
                  </p>
                </>
              )}
            </div>
            <Link
              to="/settings?section=storage"
              className={buttonClassName({ tone: 'quiet', className: 'underline' })}
            >
              Review storage
            </Link>
          </li>
        )}
        {failedApps > 0 && (
          <li className="flex flex-wrap items-center justify-between gap-3 rounded-shape-medium bg-surface-container-high p-3">
            <div className="min-w-0">
              <p className="font-semibold text-error">
                {failedApps === 1 ? 'One app needs attention' : failedApps + ' apps need attention'}
              </p>
              <p className="text-body-small">The application registry reports a failure.</p>
            </div>
            <Link
              to="/settings?section=apps"
              className={buttonClassName({ tone: 'quiet', className: 'underline' })}
            >
              Review apps
            </Link>
          </li>
        )}
      </ul>
    </TonalSurface>
  )
}
