import type { PackageMetadata } from '@usecloud/manifest'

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
      <h3 className="mb-1 text-title-medium font-semibold">{title}</h3>
      <div className="grid gap-1 rounded-shape-panel border border-outline-variant p-[var(--shape-panel-gap)]">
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
