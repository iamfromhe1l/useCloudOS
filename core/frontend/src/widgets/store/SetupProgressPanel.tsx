import type { useApplicationRegistry, useCatalog } from '@/entities/application'
import { ExpressiveSurface, PillButton } from '@/shared/ui'

import type { setupProgress } from './setup-progress'

export function SetupProgressPanel({
  selected,
  next,
  progress,
  catalog,
  registry,
}: {
  selected: { id: string }[]
  next?: string
  progress: ReturnType<typeof setupProgress>
  catalog: ReturnType<typeof useCatalog>
  registry: ReturnType<typeof useApplicationRegistry>
}) {
  const { registryConfirmed, catalogConfirmed, step } = progress
  const loading = catalog.isFetching || registry.isFetching
  const installedCount = selected.filter((app) => step(app.id).installed).length
  const attention = selected.some((app) => step(app.id).warning)
  return (
    <ExpressiveSurface tone="secondary" className="space-y-2 p-4 @max-[17rem]/setup:px-1">
      <h3 className="text-title-large font-semibold sm:text-headline-small">
        {loading
          ? 'Checking apps…'
          : !registryConfirmed || !catalogConfirmed
            ? 'Check app status'
            : next
              ? 'Next up · ' + next
              : attention
                ? 'Check app setup'
                : installedCount === selected.length
                  ? 'All selected apps installed'
                  : 'Some packages unavailable'}
      </h3>
      <div aria-hidden="true" className="flex gap-1">
        {selected.map((app) => (
          <span
            key={app.id}
            className={
              'h-2 flex-1 rounded-full ' +
              (step(app.id).installed ? 'bg-primary' : 'bg-outline-variant')
            }
          />
        ))}
      </div>
      <p role="status" className="text-body-medium">
        {registryConfirmed
          ? `${installedCount} of ${selected.length} installed · ${selected.length - installedCount} not installed`
          : `${selected.length} selected · installed status unknown`}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {!registryConfirmed && <p>Installed apps are not confirmed.</p>}
        <PillButton
          tone="quiet"
          aria-disabled={registry.isFetching || undefined}
          onClick={() => {
            if (!registry.isFetching) void registry.refetch()
          }}
        >
          Refresh installed apps
        </PillButton>

        {!catalogConfirmed && <p>Catalog availability is unknown.</p>}
        <PillButton
          tone="quiet"
          aria-disabled={catalog.isFetching || undefined}
          onClick={() => {
            if (!catalog.isFetching) void catalog.refetch()
          }}
        >
          Refresh catalog
        </PillButton>
      </div>
    </ExpressiveSurface>
  )
}
