import { onlineManager, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useReducer } from 'react'

import { portEvidence } from './portEvidence'
import type { StaticPlan } from './staticPlan'

export const PortReadAccess = createContext(false)

export function PortCheck({ plan }: { plan: StaticPlan }) {
  const allowed = useContext(PortReadAccess)
  const published = plan.services.flatMap((service) =>
    service.ports.map((port) => ({
      service: service.name,
      key: port.published + '/' + port.protocol,
    })),
  )
  return (
    <section
      aria-label="Published port comparison"
      className="space-y-2 rounded-shape-medium bg-surface-container-high p-3 text-body-small"
    >
      <h5 className="text-title-medium font-medium">Published ports</h5>
      {!published.length ? (
        <p>No fixed published ports in the supported plan.</p>
      ) : !allowed ? (
        <p>Comparison unavailable without container read access.</p>
      ) : (
        <ObservedPorts published={published} />
      )}
    </section>
  )
}

function ObservedPorts({ published }: { published: { service: string; key: string }[] }) {
  const client = useQueryClient()
  const [, refresh] = useReducer((n) => n + 1, 0)
  const now = Date.now()
  const evidence = onlineManager.isOnline() ? portEvidence(client, now) : undefined
  const expires = evidence?.expires
  useEffect(() => {
    const unsubscribe = client.getQueryCache().subscribe((event) => {
      if (event.query.queryKey[0] === 'containers' && ['updated', 'removed'].includes(event.type))
        refresh()
    })
    const reconnect = onlineManager.subscribe(() => refresh())
    window.addEventListener('visibilitychange', refresh)
    refresh()
    return () => {
      unsubscribe()
      reconnect()
      window.removeEventListener('visibilitychange', refresh)
    }
  }, [client])
  useEffect(() => {
    if (!expires || !Number.isFinite(expires)) return
    const timeout = setTimeout(refresh, Math.max(0, expires - Date.now()))
    return () => clearTimeout(timeout)
  }, [expires])
  const current = evidence?.inventory === 'current'
  return (
    <>
      <p>
        Only recently viewed container details are compared. No host check is made. A port without a
        match may still be in use.
      </p>
      <p role="status">
        {!current
          ? evidence?.inventory === 'unknown'
            ? 'Inventory unavailable.'
            : 'Inventory offline or out of date.'
          : evidence.checked + evidence.missing + evidence.stale === 0
            ? 'No containers listed. Port use is unknown.'
            : 'Checked: ' +
              evidence.checked +
              ' · Missing details: ' +
              evidence.missing +
              ' · Out of date: ' +
              evidence.stale}
      </p>
      {current && evidence.unpublished > 0 && (
        <p>Bindings without a published host port skipped: {evidence.unpublished}.</p>
      )}
      {current && evidence.checked > 0 && (
        <ul className="space-y-2">
          {published.map(({ service, key }) => {
            const names = evidence.matches.get(key)
            return (
              <li key={key}>
                <strong>
                  {service} · {key}
                </strong>
                <br />
                {names
                  ? 'Possible conflict with ' + Array.from(names).join(', ')
                  : 'No match in checked details.'}
              </li>
            )
          })}
        </ul>
      )}
      {(!current || evidence.missing + evidence.stale > 0) && (
        <p>
          Unchecked ports are unknown. Open container details in Inventory before previewing again.
          Leaving clears this draft.
        </p>
      )}
    </>
  )
}
