import { useLayoutEffect, useRef } from 'react'

import { ActionGroup, PillButton, StatusChip, TonalSurface } from '@/shared/ui'

import type { useUpdateInbox } from './useUpdateInbox'

export function UpdateInbox({
  inbox,
  search,
  open,
}: {
  inbox: ReturnType<typeof useUpdateInbox>
  search: string
  open: (id: string) => void
}) {
  const { rows, all, setAll, busy, active } = inbox
  const retry = useRef<HTMLButtonElement>(null)
  const focused = useRef<HTMLButtonElement | null>(null)
  const restore = useRef<string | null>(null)
  useLayoutEffect(() => {
    const button = retry.current
    const prior = focused.current
    if (button && prior && !prior.isConnected && document.activeElement === document.body) {
      focused.current = null
      restore.current = prior.getAttribute('aria-label')
      button.focus()
    }
    if (!busy && restore.current) {
      const label = restore.current
      restore.current = null
      if (button && document.activeElement === button)
        Array.from(
          button.closest('section')!.querySelectorAll<HTMLButtonElement>('[data-catalog-details]'),
        )
          .find((el) => el.getAttribute('aria-label') === label)
          ?.focus()
    }
  }, [busy, rows])
  if (!inbox.owner) return null
  const newer = rows?.filter((r) => r.status === 'Newer')
  const unknown = rows?.filter((r) => !['Newer', 'Older', 'Same precedence'].includes(r.status))
  const term = search.trim().toLowerCase()
  const visible = (all ? rows : newer)?.filter((r) =>
    r.search.some((v) => v.toLowerCase().includes(term)),
  )
  return (
    <section aria-label="Catalog versions" className="grid min-w-0 gap-2 wrap-anywhere">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <ActionGroup className={active ? 'w-fit @min-[48rem]/catalog:ml-auto' : 'w-fit'}>
          <PillButton
            tone="tonal"
            aria-expanded={active}
            onClick={() => (active ? inbox.close() : void inbox.check())}
          >
            {active ? 'Back to installed' : 'Check versions'}
          </PillButton>
          {active && (
            <PillButton
              ref={retry}
              onBlur={() => {
                restore.current = null
              }}
              aria-disabled={busy}
              onClick={() => {
                if (!busy) void inbox.check()
              }}
            >
              Check again
            </PillButton>
          )}
        </ActionGroup>
        {active && (
          <div role="status" className="min-w-0 @min-[48rem]/catalog:order-first">
            {busy ? (
              'Checking versions…'
            ) : !rows ? (
              'Versions unconfirmed. Check again as admin.'
            ) : (
              <>
                <h2 className="text-title-large font-semibold">
                  {newer?.length} newer in local catalog
                </h2>
                <p className="text-body-small">
                  {rows.length} installed · {unknown?.length} unconfirmed · Version check only.
                  Review before installing.
                </p>
              </>
            )}
          </div>
        )}
        {active && (
          <ActionGroup aria-label="Version filter" className="w-fit">
            {['Newer', 'All versions'].map((label, i) => (
              <PillButton
                key={label}
                aria-pressed={all === !!i}
                tone={all === !!i ? 'primary' : 'quiet'}
                onClick={() => setAll(!!i)}
              >
                {label}
              </PillButton>
            ))}
          </ActionGroup>
        )}
      </div>
      {visible?.length === 0 && (
        <p>
          {term
            ? 'No matches for this search.'
            : all
              ? 'No installed apps reported.'
              : 'See All versions for other results.'}
        </p>
      )}
      <div className="grid min-w-0 gap-2 @min-[48rem]/catalog:grid-cols-2">
        {visible?.map((row) => (
          <TonalSurface key={row.id} className="grid min-w-0 gap-2 max-[360px]:px-1">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <h3 className="text-title-medium font-semibold">
                <bdi>{row.name}</bdi>
              </h3>
              <StatusChip
                className="max-[360px]:gap-1 max-[360px]:px-1"
                tone={row.status === 'Trust blocked' ? 'warning' : 'neutral'}
              >
                {row.status}
              </StatusChip>
            </div>
            <span className="text-body-small text-on-surface-variant">{row.id}</span>
            {['Newer', 'Older', 'Same precedence'].includes(row.status) && (
              <p className="text-body-medium">
                Installed {row.before} · Catalog {row.after}
              </p>
            )}
            {row.status === 'Newer' && (
              <div
                className="flex flex-wrap items-center justify-between gap-2"
                data-catalog-app={row.id}
              >
                <span className="text-body-small">
                  {row.added} new permission {row.added === 1 ? 'request' : 'requests'}
                </span>
                <PillButton
                  data-catalog-details=""
                  onFocus={(e) => {
                    focused.current = e.currentTarget
                  }}
                  onBlur={(e) => {
                    if (e.relatedTarget) focused.current = null
                  }}
                  aria-label={'Review ' + row.name + ' · ' + row.id}
                  tone="tonal"
                  onClick={() => void inbox.check({ open: () => open(row.id) })}
                >
                  Review
                </PillButton>
              </div>
            )}
          </TonalSurface>
        ))}
      </div>
    </section>
  )
}
