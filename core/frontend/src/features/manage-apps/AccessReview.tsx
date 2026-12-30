import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { type InstalledApplication, useRegistryBlock } from '@/entities/application'
import { request } from '@/shared/api'
import { PillButton, SelectField, StatusChip, TonalSurface } from '@/shared/ui'

import { accessGroups } from './access'

type Props = {
  apps: InstalledApplication[]
  received: number
  busy: boolean
  refresh: () => void
  manage: (id: string) => void
}
type Reading = Pick<Props, 'apps' | 'received'>
type ReviewProps = Omit<Props, 'refresh'> & {
  adminId: string
  fallback?: RefObject<HTMLElement | null>
  read: () => Promise<Reading | undefined>
}

export function AccessReview({ fallback, adminId, read, ...props }: ReviewProps) {
  const active = useRef<AbortController | null>(null)
  const [verified, setVerified] = useState<Reading>()
  const [checking, setChecking] = useState(false)
  useLayoutEffect(() => () => active.current?.abort(), [])
  async function check() {
    const controller = new AbortController()
    active.current = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
    async function isAdmin() {
      const session = await request<{ id: string; role: string }>('/api/v1/session', {
        signal,
        cache: 'no-store',
      })
      return !signal.aborted && session?.id === adminId && session.role === 'admin'
    }
    setChecking(true)
    setVerified(undefined)
    try {
      if (!(await isAdmin())) return
      const result = await read()
      if (result && !signal.aborted && (await isAdmin())) setVerified(result)
    } catch {
      // An unavailable session cannot confirm administrator access.
    } finally {
      if (!controller.signal.aborted) setChecking(false)
    }
  }
  const returnFocus = useCallback(
    (node: HTMLElement | null) => () => {
      if (node?.contains(document.activeElement)) fallback?.current?.focus()
    },
    [fallback],
  )
  const [open, setOpen] = useState(false)
  return (
    <section ref={returnFocus} aria-label="App access" className="grid min-w-0 gap-2 wrap-anywhere">
      <PillButton
        aria-expanded={open}
        tone="tonal"
        className="w-fit max-w-full whitespace-normal"
        onClick={() => {
          if (open) {
            active.current?.abort()
            setVerified(undefined)
            setChecking(false)
          } else void check()
          setOpen(!open)
        }}
      >
        {open ? 'Close review' : 'Review access'}
      </PillButton>
      {open && (
        <Report
          {...props}
          refresh={() => void check()}
          busy={checking || props.busy}
          received={
            verified?.apps === props.apps && verified.received === props.received
              ? props.received
              : 0
          }
        />
      )}
    </section>
  )
}
function Report({ apps, received, busy, refresh, manage }: Props) {
  const block = useRegistryBlock()
  const [filter, setFilter] = useState('All')
  const refreshButton = useRef<HTMLButtonElement>(null)
  const focusFallback = useCallback(
    (node: HTMLDivElement | null) => () => {
      if (node?.contains(document.activeElement)) refreshButton.current?.focus()
    },
    [],
  )
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setTimeout(
      () => tick((n) => n + 1),
      Math.max(0, Math.min(60000, 60000 - (Date.now() - received))),
    )
    return () => clearTimeout(timer)
  }, [received])
  const age = Date.now() - received
  const groups =
    !block && !busy && received > 0 && age >= 0 && age < 60000 ? accessGroups(apps) : undefined
  const categories = Array.from(new Set(groups?.map((g) => g.category)))
  const resource = categories.includes(filter) ? filter : 'All'
  const visible = groups?.filter((g) => resource === 'All' || g.category === resource)
  return (
    <div className="grid min-w-0 gap-3 text-body-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-medium font-semibold">Access by resource</h3>
        <PillButton
          ref={refreshButton}
          aria-disabled={busy}
          onClick={() => {
            if (!busy) refresh()
          }}
        >
          Refresh
        </PillButton>
      </div>
      <p role="status">
        {block === 'denied'
          ? 'Registry access denied.'
          : busy
            ? 'Checking registry…'
            : !groups
              ? 'Access unconfirmed. Refresh the registry.'
              : groups.length === 0
                ? 'No permissions requested.'
                : 'Administrator role · ' + new Date(received).toLocaleTimeString()}
      </p>
      {groups && groups.length > 0 && (
        <div ref={focusFallback} className="grid min-w-0 gap-2">
          <p>Role permissions don’t confirm app activity or connections.</p>
          <SelectField
            label="Resource"
            variant="filled"
            value={resource}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="All">All</option>
            {categories.map((key) => (
              <option key={key} value={key}>
                {key.charAt(0).toUpperCase() + key.slice(1)}
              </option>
            ))}
          </SelectField>
          {visible?.map((g) => (
            <TonalSurface key={g.key} className="grid min-w-0 gap-2 max-[360px]:px-1">
              <h4 className="text-title-medium font-semibold">{g.title}</h4>
              <span className="text-on-surface-variant">
                {g.key} · {g.rows.length} requested · {g.rows.filter((r) => r.granted).length}{' '}
                granted
              </span>
              {g.rows.map((row) => (
                <div
                  key={row.id}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-shape-row bg-surface p-2 max-[360px]:px-1"
                >
                  <div className="grid min-w-0 flex-1 basis-48 gap-1">
                    <strong className="text-body-medium font-semibold">
                      <bdi>{row.name}</bdi> · {row.id}
                    </strong>
                    <StatusChip
                      className="w-fit max-[360px]:gap-1 max-[360px]:px-1"
                      tone={row.blocked ? 'warning' : 'neutral'}
                    >
                      {row.granted ? 'Granted' : 'Requested only'}
                    </StatusChip>
                    {row.blocked ? (
                      <span className="font-semibold text-error">Publisher trust blocked</span>
                    ) : (
                      <span>Admin role · {row.granted ? 'Included' : 'Excluded'}</span>
                    )}
                  </div>
                  <PillButton
                    tone="neutral"
                    className="max-w-full whitespace-normal max-[360px]:px-1"
                    aria-label={'Manage ' + row.name + ' · ' + row.id}
                    onClick={() => manage(row.id)}
                  >
                    Manage
                  </PillButton>
                </div>
              ))}
            </TonalSurface>
          ))}
        </div>
      )}
    </div>
  )
}
