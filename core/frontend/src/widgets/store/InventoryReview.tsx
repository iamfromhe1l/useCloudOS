import { useEffect, useRef } from 'react'

import type { useApplicationRegistry, useCatalog } from '@/entities/application'
import { EmptyState, ErrorState, Icon, LoadingState, PillButton, TonalSurface } from '@/shared/ui'

import { MigrationAppRow } from './MigrationAppRow'
import { indexEntries, migrationChecklist } from './migrationChecklist'
import { MAX_INVENTORY_APPS, type MigrationReview, readInventory } from './migrationReview'
import { MigrationSummary } from './MigrationSummary'
import { rememberPlanPackage } from './plan-package-focus'

export function InventoryReview({
  back,
  review,
  setReview,
  catalog,
  registry,
  filtered,
  toggle,
  confirmed,
  catalogConfirmed,
  index,
  openPackage,
  returnId,
}: {
  back: () => void
  review: MigrationReview
  setReview: (review: MigrationReview) => void
  catalog: ReturnType<typeof useCatalog>
  registry: ReturnType<typeof useApplicationRegistry>
  filtered: boolean
  toggle: () => void
  confirmed: boolean
  catalogConfirmed: boolean
  index: ReturnType<typeof indexEntries>
  openPackage: (id: string) => void
  returnId: string | null
}) {
  const backRef = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const chooser = useRef<HTMLButtonElement>(null)
  const packageRefs = useRef(new Map<string, HTMLButtonElement>())
  const request = useRef({ token: 0 })
  const apps = review.status === 'ready' ? review.apps : []
  const { rows, unresolved, installedCount, missing, matches } = migrationChecklist(
    apps,
    confirmed ? indexEntries(registry.data?.applications) : undefined,
    catalogConfirmed ? index : undefined,
  )
  useEffect(() => {
    if (returnId) (packageRefs.current.get(returnId) ?? heading.current)?.focus()
    else backRef.current?.focus()
    const current = request.current
    return () => {
      current.token++
    }
  }, [returnId])

  const selectFile = async (file: File) => {
    const token = ++request.current.token
    setReview({ status: 'reading' })
    const result = await readInventory(file)
    if (token !== request.current.token) return
    setReview(result)
  }

  const leave = () => {
    if (review.status === 'reading') setReview({ status: 'empty' })
    back()
  }
  return (
    <div className="mx-auto max-w-4xl min-w-0 space-y-4">
      <PillButton
        ref={backRef}
        tone="quiet"
        onClick={leave}
        icon={<Icon name="arrowBack" className="size-5" />}
      >
        All applications
      </PillButton>
      <section aria-label="Migration inventory review" className="space-y-3">
        <header>
          <h2 ref={heading} tabIndex={-1} className="text-title-large font-semibold">
            Review application inventory
          </h2>
          <p className="mt-1 text-body-small text-on-surface-variant">
            Choose a JSON inventory exported from your old useCloudOS server. The file stays in this
            browser; nothing is installed, removed or restored. Store compares only entries in the
            file. The file may omit applications or metadata.
          </p>
        </header>
        <TonalSurface className="space-y-3">
          <p className="text-body-small">
            Application inventory JSON · up to 256 KiB and {MAX_INVENTORY_APPS} applications.
          </p>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void selectFile(file)
            }}
          />
          <div className="flex flex-wrap gap-2">
            <PillButton ref={chooser} onClick={() => input.current?.click()}>
              Choose inventory file
            </PillButton>
            {review.status !== 'empty' && (
              <PillButton
                tone="quiet"
                onClick={() => {
                  request.current.token++
                  setReview({ status: 'empty' })
                  chooser.current?.focus()
                }}
              >
                Clear review
              </PillButton>
            )}
          </div>
        </TonalSurface>
        {review.status === 'empty' && (
          <EmptyState
            title="Choose an inventory to compare"
            message="No file has been selected. You can leave without using a migration inventory."
          />
        )}
        {review.status === 'reading' && (
          <LoadingState message="Reading the selected inventory locally…" />
        )}
        {review.status === 'error' && (
          <ErrorState title="Inventory could not be reviewed" message={review.message} />
        )}
        {review.status === 'ready' && (
          <>
            <MigrationSummary
              count={apps.length}
              confirmed={confirmed}
              installedCount={installedCount}
              missing={missing}
              unresolved={unresolved.length}
              matches={matches}
              catalogConfirmed={catalogConfirmed}
            />
            {apps.length === 0 ? (
              <EmptyState
                title="No applications listed"
                message="This inventory is empty; it does not prove the old server had no applications."
              />
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <PillButton
                    aria-disabled={registry.isFetching || undefined}
                    onClick={() => {
                      if (!registry.isFetching) void registry.refetch()
                    }}
                  >
                    Refresh installed apps
                  </PillButton>
                  <PillButton
                    aria-disabled={catalog.isFetching || undefined}
                    onClick={() => {
                      if (!catalog.isFetching) void catalog.refetch()
                    }}
                  >
                    Refresh catalog
                  </PillButton>
                  <PillButton
                    tone={filtered ? 'primary' : 'neutral'}
                    shape="control"
                    aria-pressed={filtered}
                    onClick={toggle}
                  >
                    Differences and unknowns only
                  </PillButton>
                </div>
                {filtered && unresolved.length === 0 && (
                  <p>All listed versions match both sources. Verify data and access separately.</p>
                )}
                <TonalSurface className="divide-y divide-outline-variant py-0">
                  {(filtered ? unresolved : rows).map((row) => (
                    <MigrationAppRow
                      key={row.app.id}
                      row={row}
                      offered={!!index?.unique.has(row.app.id)}
                      catalogConfirmed={catalogConfirmed}
                      reviewRef={rememberPlanPackage(packageRefs, heading, row.app.id)}
                      openPackage={() => openPackage(row.app.id)}
                    />
                  ))}
                </TonalSurface>
              </>
            )}
          </>
        )}
      </section>
    </div>
  )
}
