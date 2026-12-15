import { useEffect, useRef, useState } from 'react'

import { useApplicationRegistry, useCatalog } from '@/entities/application'
import { EmptyState, ErrorState, Icon, LoadingState, PillButton, TonalSurface } from '@/shared/ui'

import { CatalogDetail } from './CatalogDetail'
import { MigrationAppRow } from './MigrationAppRow'
import {
  localStatus,
  MAX_INVENTORY_APPS,
  type MigrationReview,
  readInventory,
} from './migrationReview'
import { rememberPlanPackage } from './plan-package-focus'

export function StoreMigrationView({
  back,
  review,
  setReview,
}: {
  back: () => void
  review: MigrationReview
  setReview: (review: MigrationReview) => void
}) {
  const catalog = useCatalog()
  const registry = useApplicationRegistry()
  const [detailId, setDetailId] = useState<string | null>(null)
  const [returnId, setReturnId] = useState<string | null>(null)
  const candidate = catalog.data?.applications.find((app) => app.manifest.metadata.id === detailId)
  useEffect(() => {
    if (detailId && !candidate) {
      setReturnId(detailId)
      setDetailId(null)
    }
  }, [detailId, candidate])
  return candidate ? (
    <CatalogDetail
      candidate={candidate}
      back={() => {
        setReturnId(detailId)
        setDetailId(null)
      }}
      backLabel="Back to migration review"
    />
  ) : (
    <InventoryReview
      back={back}
      review={review}
      setReview={setReview}
      catalog={catalog}
      registry={registry}
      openPackage={setDetailId}
      returnId={returnId}
    />
  )
}

function InventoryReview({
  back,
  review,
  setReview,
  catalog,
  registry,
  openPackage,
  returnId,
}: {
  back: () => void
  review: MigrationReview
  setReview: (review: MigrationReview) => void
  catalog: ReturnType<typeof useCatalog>
  registry: ReturnType<typeof useApplicationRegistry>
  openPackage: (id: string) => void
  returnId: string | null
}) {
  const backRef = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const chooser = useRef<HTMLButtonElement>(null)
  const packageRefs = useRef(new Map<string, HTMLButtonElement>())
  const request = useRef({ token: 0 })
  const confirmed = registry.isSuccess && registry.fetchStatus === 'idle'
  const catalogConfirmed = catalog.isSuccess && catalog.fetchStatus === 'idle'
  const installed = confirmed
    ? new Map(
        registry.data.applications.map((app) => [
          app.manifest.metadata.id,
          app.manifest.metadata.version,
        ]),
      )
    : undefined
  const offered = new Set(catalog.data?.applications.map((app) => app.manifest.metadata.id))
  const apps = review.status === 'ready' ? review.apps : []
  const missing = apps.filter((app) => localStatus(app, installed) === 'missing').length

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
            <TonalSurface role="status" className="space-y-2">
              <p className="text-title-medium font-semibold">
                {apps.length} {apps.length === 1 ? 'application' : 'applications'} listed
              </p>
              <p className="text-body-medium">
                {confirmed
                  ? `${apps.length - missing} installed · ${missing} not installed`
                  : 'Installed status is not confirmed. No apps are counted as missing.'}
              </p>
              {apps.length === MAX_INVENTORY_APPS && (
                <p className="text-body-small text-on-surface-variant">
                  This file reaches the {MAX_INVENTORY_APPS}-application limit. It could list every
                  application or omit some. Check the old server for any other apps you need.
                </p>
              )}
              <p className="text-body-small text-on-surface-variant">
                Review missing apps individually in Store. A different version is not an instruction
                to update or downgrade. Package presence does not confirm compatibility, service
                readiness or data restoration.
              </p>
            </TonalSurface>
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
                </div>
                <TonalSurface className="divide-y divide-outline-variant py-0">
                  {apps.map((app) => (
                    <MigrationAppRow
                      key={app.id}
                      app={app}
                      status={localStatus(app, installed)}
                      localVersion={installed?.get(app.id)}
                      offered={offered.has(app.id)}
                      catalogConfirmed={catalogConfirmed}
                      reviewRef={rememberPlanPackage(packageRefs, heading, app.id)}
                      openPackage={() => openPackage(app.id)}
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
