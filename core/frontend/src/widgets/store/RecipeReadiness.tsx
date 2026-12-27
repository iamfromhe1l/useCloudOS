import { useEffect, useRef, useState } from 'react'

import { useApplicationRegistry, useCatalog } from '@/entities/application'
import type { CatalogRecipe } from '@/features/catalog-recipes'
import { InstallDecisionSummary } from '@/features/install-app'
import { useConfirmedRead } from '@/shared/lib'
import { Icon, PillButton, StatusChip, TonalSurface } from '@/shared/ui'

import { CatalogCard } from './CatalogCard'
import { rememberPlanPackage } from './plan-package-focus'
import { type observeVersion, reviewRecipe } from './recipe-readiness'

function describe(match: ReturnType<typeof observeVersion>, source: string, missing: string) {
  switch (match.kind) {
    case 'unknown':
      return source + ' unknown'
    case 'ambiguous':
      return source + ' unclear · duplicate IDs'
    case 'missing':
      return missing
    case 'different':
      return source + ' ' + match.version + ' · differs'
    case 'exact':
      return source + ' ' + match.version + ' · matches'
  }
}

function reading(cached: boolean, paused: boolean, busy: boolean) {
  const state = paused ? 'Waiting for connection' : busy ? 'Checking' : 'Unavailable'
  return cached ? state + ' · previous reading withheld' : state
}

export function RecipeReadiness({ recipe, back }: { recipe: CatalogRecipe; back: () => void }) {
  const catalog = useCatalog()
  const registry = useApplicationRegistry()
  const offered = useConfirmedRead(catalog) && Array.isArray(catalog.data?.applications)
  const known = useConfirmedRead(registry) && Array.isArray(registry.data?.applications)
  const rows = reviewRecipe(
    recipe,
    offered ? catalog.data?.applications : undefined,
    known ? registry.data?.applications : undefined,
  )
  const ordered = rows.some(({ app }) => app.dependencies.length > 0)
  const exact = rows.filter((row) => row.offered.kind === 'exact').length
  const installed = rows.filter((row) => row.local.kind === 'exact').length
  const [detail, setDetail] = useState<{ id: string; digest: string } | null>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const links = useRef(new Map<string, HTMLButtonElement>())
  const restore = useRef<string | null>(null)
  useEffect(() => {
    const origin = restore.current
    restore.current = null
    const target = origin ? (links.current.get(origin) ?? heading.current) : backRef.current
    target?.focus()
  }, [detail])
  const selected = rows.find((row) => row.app.id === detail?.id)
  const candidate = selected?.offered.kind === 'exact' ? selected.offered.entry : undefined
  if (detail)
    return (
      <div className="mx-auto max-w-3xl min-w-0 space-y-4">
        <PillButton
          ref={backRef}
          tone="quiet"
          onClick={() => {
            restore.current = detail.id
            setDetail(null)
          }}
        >
          Back to recipe review
        </PillButton>
        {candidate && candidate.digest === detail.digest ? (
          <>
            <CatalogCard candidate={candidate} detail readOnly />
            <TonalSurface className="space-y-2 wrap-anywhere">
              <h3 className="text-title-medium">
                {detail.id} · {candidate.manifest.metadata.version}
              </h3>
              <InstallDecisionSummary selected={candidate} local={false} />
              <p className="text-body-small">
                Verification applies to this catalog package only. The recipe does not verify its
                publisher or grant access.
              </p>
            </TonalSurface>
          </>
        ) : (
          <p role="status">Package changed or unavailable. Return to review the current catalog.</p>
        )}
      </div>
    )
  return (
    <section
      aria-label="Recipe review"
      className="mx-auto max-w-4xl min-w-0 space-y-3 wrap-anywhere"
    >
      <PillButton
        ref={backRef}
        icon={<Icon name="arrowBack" className="size-5" />}
        tone="quiet"
        onClick={back}
      >
        Back to declarations
      </PillButton>
      <div className="space-y-2">
        <h2 ref={heading} tabIndex={-1} className="text-title-large font-semibold">
          {recipe.title}
        </h2>
        <p className="text-body-small text-on-surface-variant">
          Read-only · Version matches do not verify package identity, trust, configuration or
          service health.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {[
          {
            name: 'Catalog',
            query: catalog,
            confirmed: offered,
            count: exact,
            icon: 'apps' as const,
          },
          {
            name: 'Installed apps',
            query: registry,
            confirmed: known,
            count: installed,
            icon: 'dns' as const,
          },
        ].map(({ name, query, confirmed, count, icon }) => (
          <div
            key={name}
            className="flex items-center gap-2 rounded-shape-row bg-secondary-container p-3 text-on-secondary-container"
          >
            <Icon name={icon} className="size-6 shrink-0" />
            <div role="status" className="min-w-0 flex-1">
              <h3 className="text-label-large">{name}</h3>
              <p className="text-title-medium font-semibold">
                {confirmed ? count + ' of ' + rows.length + ' versions match' : 'Unknown'}
              </p>
              {!confirmed && (
                <p className="text-body-small">
                  {reading(!!query.data, query.fetchStatus === 'paused', query.isFetching)}
                </p>
              )}
            </div>
            <PillButton
              tone="neutral"
              iconOnly
              aria-label={'Refresh ' + name.toLowerCase()}
              aria-disabled={query.fetchStatus !== 'idle'}
              icon={<Icon name="refresh" className="size-5" />}
              onClick={() => {
                if (query.fetchStatus === 'idle') void query.refetch()
              }}
            >
              <span className="sr-only">Refresh</span>
            </PillButton>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-title-medium font-semibold">
          {ordered ? 'Dependencies first' : 'Independent entries'}
        </h3>
        <StatusChip>
          {ordered ? rows.length + ' applications' : 'No dependencies declared'}
        </StatusChip>
      </div>
      <TonalSurface className="py-0">
        <ol className="divide-y divide-outline-variant">
          {rows.map(({ app, offered: match, local, pending }, i) => (
            <li key={app.id} className="space-y-2 py-3">
              <div className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_1.25fr]">
                <div>
                  <h4 className="flex items-center gap-2 text-title-medium font-semibold">
                    {ordered ? (
                      <span className="grid size-8 shrink-0 place-items-center rounded-shape-pill bg-secondary-container text-on-secondary-container">
                        {i + 1}
                      </span>
                    ) : (
                      <Icon name="apps" className="size-5 shrink-0" />
                    )}
                    {app.name}
                  </h4>
                  <p className="text-body-small text-on-surface-variant">
                    Recipe · {app.id} · {app.version}
                  </p>
                </div>
                {[match, local].map((value, index) => (
                  <div key={index}>
                    <StatusChip
                      tone={
                        value.kind === 'exact'
                          ? 'info'
                          : value.kind === 'missing'
                            ? 'neutral'
                            : 'warning'
                      }
                    >
                      {index === 0
                        ? describe(value, 'Catalog', 'Not offered in this catalog')
                        : describe(value, 'Installed version', 'Not installed')}
                    </StatusChip>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-body-small">
                <div className="min-w-0 flex-1 basis-64 space-y-1">
                  {app.dependencies.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-label-medium">Depends on</span>
                      {app.dependencies.map((id) => (
                        <StatusChip key={id} tone={pending.includes(id) ? 'warning' : 'info'}>
                          {id} · {pending.includes(id) ? 'Check first' : 'Version matches'}
                        </StatusChip>
                      ))}
                    </div>
                  )}
                  {app.requirements.length > 0 && (
                    <p className="text-on-surface-variant">
                      <span className="text-label-medium">Requires · </span>
                      {app.requirements.join(' · ')}
                    </p>
                  )}
                </div>
                {match.kind === 'exact' && match.entry.digest && (
                  <PillButton
                    tone={exact === 1 ? 'primary' : 'neutral'}
                    icon={<Icon name="chevronRight" className="size-5" />}
                    ref={rememberPlanPackage(links, heading, app.id)}
                    className="max-w-full wrap-anywhere whitespace-normal"
                    onClick={() => setDetail({ id: app.id, digest: match.entry.digest })}
                  >
                    Review {app.name} in Store
                  </PillButton>
                )}
              </div>
            </li>
          ))}
        </ol>
      </TonalSurface>
      <p className="text-body-small text-on-surface-variant">
        Only unique, exact catalog matches with a package digest can be reviewed.
      </p>
    </section>
  )
}
