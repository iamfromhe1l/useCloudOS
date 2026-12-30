import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import { Icon, PillButton } from '@/shared/ui'

import { check, denied, list, lookup, record } from './api'
import { Approval } from './Approval'
import { DecisionForm } from './DecisionForm'
import { History } from './History'
import { type Action, type Entry, type Target } from './model'
import { Selector } from './Selector'

type Screen =
  | { kind: 'busy' }
  | { kind: 'list'; rows: Entry[]; partial: boolean }
  | { kind: 'error'; target?: Target; denied: boolean; stale?: boolean }
  | { kind: 'detail'; target: Target; pin?: Entry; note?: string; match?: boolean; action?: Action }

export default function Review({ checking }: { checking: boolean }) {
  const [screen, set] = useState<Screen>({ kind: 'busy' })
  const anchor = useRef<HTMLHeadingElement>(null)
  // Scoped to the current admin dialog. Never retain POST bodies for recovery.
  const pending = useRef<Target | null>(null)
  const active = useRef<AbortController | null>(null)
  const run = useCallback((load: (signal: AbortSignal) => Promise<Screen>, target?: Target) => {
    if (active.current) return
    const job = new AbortController()
    active.current = job
    set({ kind: 'busy' })
    function finish(next: Screen) {
      if (active.current !== job) return
      active.current = null
      if (next.kind !== 'error' || next.denied) pending.current = null
      set(next)
    }
    void load(job.signal).then(finish, (error) =>
      finish({ kind: 'error', target: denied(error) ? undefined : target, denied: denied(error) }),
    )
  }, [])
  const browse = useCallback(() => {
    run(async (signal) => ({ kind: 'list', ...(await list(signal)) }))
  }, [run])
  const choose = useCallback(
    (target: Target) => {
      const note = pending.current ? 'Decision unconfirmed. Review the current record.' : undefined
      run(
        async (signal) => ({ kind: 'detail', target, pin: await lookup(target, signal), note }),
        target,
      )
    },
    [run],
  )
  // Session polling must invalidate results, but an unsubmitted approval
  // contains only independent input. Keep it in the DOM for this admin only.
  const drafting = screen.kind === 'detail' && screen.action === 'approve'
  const sessionCheck = checking && !drafting
  useLayoutEffect(() => {
    if (sessionCheck) set({ kind: 'busy' })
    else if (pending.current) choose(pending.current)
    else browse()
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [browse, choose, sessionCheck])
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
      <h2 tabIndex={-1} ref={anchor} className="text-title-large font-semibold">
        {title}
      </h2>
      {screen.kind === 'busy' && <p role="status">Waiting for this server…</p>}
      {screen.kind === 'error' && (
        <>
          <p role="alert">
            {screen.denied
              ? 'Sign in again as an administrator.'
              : screen.stale
                ? 'Release changed. Refresh to see the current decision.'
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
          invalidate={(denied) =>
            set({
              kind: 'error',
              denied,
              stale: !denied,
              target: denied ? undefined : screen.target,
            })
          }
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
            if (!action) return
            pending.current = target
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
  invalidate,
  back,
  refresh,
  verify,
  submit,
}: {
  checking: boolean
  screen: Extract<Screen, { kind: 'detail' }>
  edit: (action?: Action) => void
  invalidate: (denied: boolean) => void
  back: () => void
  refresh: () => void
  verify: (pin: Entry) => void
  submit: (body: object) => void
}) {
  const { pin, note, match, action } = screen
  return (
    <>
      <div className="grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2">
        <Approval pin={pin} note={note} />
        {!action && (
          <div
            className="space-y-2 rounded-shape-panel bg-surface-container p-3 text-body-small"
            role="status"
          >
            <p className="flex items-start gap-2 font-semibold">
              <Icon name={match ? 'checkCircle' : 'info'} className="size-5 shrink-0" />
              {match === undefined
                ? 'Signature not checked'
                : match
                  ? 'Signature matched offline'
                  : 'Signature unknown'}
            </p>
            <p className="text-on-surface-variant">Runtime, network and backups unknown.</p>
          </div>
        )}
      </div>
      {action ? (
        <fieldset disabled={checking} className="min-w-0">
          {checking && <p role="status">Checking session…</p>}
          <DecisionForm action={action} pin={pin} submit={submit} cancel={() => edit()} />
        </fieldset>
      ) : (
        <>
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
              Back
            </PillButton>
            <PillButton tone="quiet" onClick={refresh}>
              Refresh
            </PillButton>
          </div>
          {pin ? (
            <History pin={pin} invalidate={invalidate} />
          ) : (
            <p className="text-body-small text-on-surface-variant">No decision history.</p>
          )}
        </>
      )}
    </>
  )
}
