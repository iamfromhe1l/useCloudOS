import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import { Icon, PillButton, StatusChip } from '@/shared/ui'

import { check, denied, list, lookup, record } from './api'
import { DecisionForm } from './DecisionForm'
import { type Action, type Entry, type Target } from './model'
import { Selector } from './Selector'

type Screen =
  | { kind: 'busy' }
  | { kind: 'list'; rows: Entry[]; partial: boolean }
  | { kind: 'error'; target?: Target; denied: boolean }
  | { kind: 'detail'; target: Target; pin?: Entry; note?: string; match?: boolean; action?: Action }

export default function Review({ checking }: { checking: boolean }) {
  const [screen, set] = useState<Screen>({ kind: 'busy' })
  const anchor = useRef<HTMLHeadingElement>(null)
  const active = useRef<AbortController | null>(null)
  const run = useCallback((load: (signal: AbortSignal) => Promise<Screen>, target?: Target) => {
    if (active.current) return
    const job = new AbortController()
    active.current = job
    set({ kind: 'busy' })
    function finish(next: Screen) {
      if (active.current !== job) return
      active.current = null
      set(next)
    }
    void load(job.signal).then(finish, (error) =>
      finish({ kind: 'error', target, denied: denied(error) }),
    )
  }, [])
  const browse = useCallback(() => {
    run(async (signal) => ({ kind: 'list', ...(await list(signal)) }))
  }, [run])
  function choose(target: Target) {
    run(async (signal) => ({ kind: 'detail', target, pin: await lookup(target, signal) }), target)
  }
  // Session polling must invalidate results, but an unsubmitted approval
  // contains only independent input. Keep it in the DOM for this admin only.
  const drafting = screen.kind === 'detail' && screen.action === 'approve'
  const sessionCheck = checking && !drafting
  useLayoutEffect(() => {
    if (sessionCheck) set({ kind: 'busy' })
    else browse()
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [browse, sessionCheck])
  useLayoutEffect(() => {
    const node = anchor.current
    if (
      node &&
      (document.activeElement === document.body ||
        node.closest('[role=dialog]') === document.activeElement)
    )
      node.focus()
  }, [screen])
  if (checking && !drafting) return <p role="status">Checking session…</p>
  const title =
    screen.kind === 'list'
      ? 'Find an archive'
      : screen.kind === 'busy'
        ? 'Checking…'
        : screen.kind === 'error'
          ? 'Review unavailable'
          : screen.target.app + ' · ' + screen.target.version
  return (
    <div className="space-y-3">
      <h2 tabIndex={-1} ref={anchor} className="text-title-medium font-semibold">
        {title}
      </h2>
      {screen.kind === 'busy' && <p role="status">Waiting for this server…</p>}
      {screen.kind === 'error' && (
        <>
          <p role="alert">
            {screen.denied
              ? 'Sign in again as an administrator.'
              : 'No confirmed result. Refresh before making a decision.'}
          </p>
          {!screen.denied && (
            <PillButton
              tone="primary"
              onClick={() => (screen.target ? choose(screen.target) : browse())}
            >
              Refresh
            </PillButton>
          )}
        </>
      )}
      {screen.kind === 'list' && <Selector screen={screen} choose={choose} />}
      {screen.kind === 'detail' && (
        <Detail
          checking={checking}
          screen={screen}
          back={browse}
          refresh={() => choose(screen.target)}
          edit={(action) => set({ kind: 'detail', pin: screen.pin, target: screen.target, action })}
          verify={(pin) =>
            run(
              async (signal) => ({
                kind: 'detail',
                target: screen.target,
                pin,
                match: await check(pin, signal),
              }),
              screen.target,
            )
          }
          submit={(body) => {
            const { action, target } = screen
            if (action)
              run(
                async (signal) => ({
                  kind: 'detail',
                  target,
                  ...(await record(target, action, body, signal)),
                }),
                target,
              )
          }}
        />
      )}
    </div>
  )
}

function Detail({
  checking,
  screen,
  edit,
  back,
  refresh,
  verify,
  submit,
}: {
  checking: boolean
  screen: Extract<Screen, { kind: 'detail' }>
  edit: (action?: Action) => void
  back: () => void
  refresh: () => void
  verify: (pin: Entry) => void
  submit: (body: object) => void
}) {
  const { pin, note, match, action } = screen
  return (
    <>
      <div className="space-y-2 rounded-shape-panel bg-surface-container-high p-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip tone={pin?.status === 'recorded' ? 'info' : 'warning'}>
            {pin?.status ?? 'No decision'}
          </StatusChip>
          {pin && <span>Revision {pin.revision}</span>}
        </div>
        {pin?.expires && <p>Expires {pin.expires}</p>}
        {pin?.status === 'revoked' && <p>Permanent. This version cannot be approved again.</p>}
        {note && <p role="status">{note}</p>}
      </div>
      {action ? (
        <fieldset disabled={checking} className="min-w-0">
          {checking && <p role="status">Checking session…</p>}
          <DecisionForm action={action} pin={pin} submit={submit} cancel={() => edit()} />
        </fieldset>
      ) : (
        <>
          <div className="space-y-1" role="status">
            <p className="flex items-start gap-2 font-semibold">
              <Icon name={match ? 'checkCircle' : 'info'} className="size-5 shrink-0" />
              {match === undefined
                ? 'Signature not checked'
                : match
                  ? 'Signature matched offline'
                  : 'Signature unknown'}
            </p>
            <p className="text-on-surface-variant">
              Running status, network access and backups are unknown.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!pin && (
              <PillButton tone="primary" onClick={() => edit('approve')}>
                Approve release
              </PillButton>
            )}
            {pin?.status === 'recorded' && (
              <PillButton tone="primary" onClick={() => verify(pin)}>
                Check archive
              </PillButton>
            )}
            {pin && pin.status !== 'revoked' && (
              <>
                <PillButton
                  tone={pin.status === 'expired' ? 'primary' : 'neutral'}
                  onClick={() => edit('renew')}
                >
                  Renew
                </PillButton>
                <PillButton tone="quiet" onClick={() => edit('revoke')}>
                  Revoke
                </PillButton>
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <PillButton tone="quiet" onClick={back}>
              All releases
            </PillButton>
            <PillButton tone="quiet" onClick={refresh}>
              Refresh
            </PillButton>
          </div>
        </>
      )}
    </>
  )
}
