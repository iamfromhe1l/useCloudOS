import type { PackageMetadata } from '@usecloud/manifest'

import { Skeleton } from '@/shared/ui'

import { CatalogCard } from './CatalogCard'

export function CatalogRows({
  rows,
  title,
  open,
}: {
  rows: readonly PackageMetadata[]
  title: string
  open: (id: string) => void
}) {
  return (
    <section aria-label={title}>
      <h3 className="mb-2 px-2 text-title-medium font-semibold">{title}</h3>
      <div className="grid gap-2 @min-[48rem]/catalog:grid-cols-2">
        {rows.map((candidate) => (
          <CatalogCard
            key={candidate.manifest.metadata.id}
            candidate={candidate}
            showDetails={() => open(candidate.manifest.metadata.id)}
          />
        ))}
      </div>
    </section>
  )
}

export function CatalogSkeleton() {
  return (
    <div role="status" aria-label="Loading catalog" className="space-y-4">
      <Skeleton className="h-36" />
      <div className="grid gap-2">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
    </div>
  )
}
