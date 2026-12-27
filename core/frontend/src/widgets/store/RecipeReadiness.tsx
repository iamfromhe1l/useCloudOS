import { useEffect, useRef, useState } from 'react'

import { useApplicationRegistry, useCatalog } from '@/entities/application'
import type { CatalogRecipe } from '@/features/catalog-recipes'
import { InstallDecisionSummary } from '@/features/install-app'
import { useConfirmedRead } from '@/shared/lib'
import { PillButton, TonalSurface } from '@/shared/ui'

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

function reading(confirmed: boolean, cached: boolean, paused: boolean, busy: boolean) {
  if (confirmed) return 'Confirmed'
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
      className="mx-auto max-w-3xl min-w-0 space-y-4 wrap-anywhere"
    >
      <PillButton ref={backRef} tone="quiet" onClick={back}>
        Back to declarations
      </PillButton>
      <div className="space-y-2">
        <h2 ref={heading} tabIndex={-1} className="text-title-large font-semibold">
          {recipe.title}
        </h2>
        <p className="text-body-small text-on-surface-variant">
          Review dependencies first. Matching IDs and versions do not verify package identity,
          trust, configuration or service health.
        </p>
      </div>
      <TonalSurface className="space-y-3">
        <div role="status" className="grid gap-3 sm:grid-cols-2">
          {[
            { name: 'Catalog', query: catalog, confirmed: offered, count: exact },
            { name: 'Installed apps', query: registry, confirmed: known, count: installed },
          ].map(({ name, query, confirmed, count }) => (
            <div key={name}>
              <h3 className="text-label-large">{name}</h3>
              <p className="text-title-medium">
                {confirmed ? count + ' of ' + rows.length + ' versions match' : 'Unknown'}
              </p>
              <p className="text-body-small text-on-surface-variant">
                {reading(confirmed, !!query.data, query.fetchStatus === 'paused', query.isFetching)}
              </p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <PillButton
            tone="neutral"
            aria-disabled={catalog.fetchStatus !== 'idle'}
            onClick={() => {
              if (catalog.fetchStatus === 'idle') void catalog.refetch()
            }}
          >
            Refresh catalog
          </PillButton>
          <PillButton
            tone="neutral"
            aria-disabled={registry.fetchStatus !== 'idle'}
            onClick={() => {
              if (registry.fetchStatus === 'idle') void registry.refetch()
            }}
          >
            Refresh installed apps
          </PillButton>
        </div>
      </TonalSurface>
      <ol className="space-y-3">
        {rows.map(({ app, offered: match, local, pending }, i) => (
          <li key={app.id}>
            <TonalSurface className="space-y-2 text-body-medium">
              <h3 className="text-title-medium font-semibold">
                {i + 1}. {app.name}
              </h3>
              <p className="text-body-small text-on-surface-variant">
                Recipe · {app.id} · {app.version}
              </p>
              <div className="grid gap-1 sm:grid-cols-2">
                <p>{describe(match, 'Catalog', 'Not offered in this catalog')}</p>
                <p>{describe(local, 'Installed version', 'Not installed')}</p>
              </div>
              <p className="text-body-small">
                {!app.dependencies.length
                  ? 'No dependencies declared'
                  : pending.length
                    ? 'Check installed dependencies first: ' + pending.join(', ')
                    : 'Installed dependency versions match: ' + app.dependencies.join(', ')}
              </p>
              {app.requirements.length > 0 && (
                <p className="text-body-small text-on-surface-variant">
                  Declared requirements · {app.requirements.join(' · ')}
                </p>
              )}
              {match.kind === 'exact' && match.entry.digest && (
                <PillButton
                  ref={rememberPlanPackage(links, heading, app.id)}
                  className="max-w-full wrap-anywhere whitespace-normal"
                  onClick={() => setDetail({ id: app.id, digest: match.entry.digest })}
                >
                  Review {app.name} in Store
                </PillButton>
              )}
            </TonalSurface>
          </li>
        ))}
      </ol>
      <p className="text-body-small">
        Only exact, unique catalog matches can be inspected here. If a version differs, compare its
        requirements separately. Nothing is installed or changed.
      </p>
    </section>
  )
}
