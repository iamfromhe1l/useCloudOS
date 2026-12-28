import { useEffect, useState } from 'react'

import { useApplicationRegistry, useCatalog } from '@/entities/application'
import { useConfirmedRead } from '@/shared/lib'

import { CatalogDetail } from './CatalogDetail'
import { InventoryReview } from './InventoryReview'
import { indexEntries } from './migrationChecklist'
import type { MigrationReview } from './migrationReview'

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
  const confirmed = useConfirmedRead(registry)
  const catalogConfirmed = useConfirmedRead(catalog)
  const index = indexEntries(catalog.data?.applications)
  const [filtered, setFiltered] = useState(false)
  const [detail, setDetail] = useState<{ id: string; version: string; digest: string } | null>(null)
  const detailId = detail?.id ?? null
  const [returnId, setReturnId] = useState<string | null>(null)
  // CatalogDetail mounts a second observer which may refresh on entry. Keep the
  // selected identity during that read, but exit on failure or replacement.
  const current = detail && catalog.isSuccess ? index?.unique.get(detail.id) : undefined
  const candidate =
    current &&
    current.digest === detail?.digest &&
    current.manifest.metadata.version === detail?.version
      ? current
      : undefined
  useEffect(() => {
    if (detailId && !candidate) {
      setReturnId(detailId)
      setDetail(null)
    }
  }, [detailId, candidate])
  return candidate ? (
    <CatalogDetail
      candidate={candidate}
      back={() => {
        setReturnId(detailId)
        setDetail(null)
      }}
      backLabel="Back to migration review"
    />
  ) : (
    <InventoryReview
      back={back}
      review={review}
      setReview={(value) => {
        setFiltered(false)
        setReview(value)
      }}
      filtered={filtered}
      toggle={() => setFiltered(!filtered)}
      confirmed={confirmed}
      catalogConfirmed={catalogConfirmed}
      index={index}
      catalog={catalog}
      registry={registry}
      openPackage={(id) => {
        const pkg = index?.unique.get(id)
        if (catalogConfirmed && pkg)
          setDetail({ id, version: pkg.manifest.metadata.version, digest: pkg.digest })
      }}
      returnId={returnId}
    />
  )
}
