import { deviceLinks, type Inventory } from '@/entities/storage'
import { StatusChip } from '@/shared/ui'

export function DeviceLinks({ reading, stale }: { reading: Inventory; stale: boolean }) {
  const rows = deviceLinks(reading, stale)
  return (
    <section
      aria-label="Device layers"
      className="grid min-w-0 gap-2 rounded-shape-panel-inner bg-surface p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-title-medium font-semibold">Device layers</h4>
        <StatusChip tone={rows?.length ? 'info' : 'neutral'}>
          {!rows ? 'Unknown' : rows.length ? rows.length + ' stacked' : 'No stacks observed'}
        </StatusChip>
      </div>
      {!!rows?.length && (
        <>
          <dl className="grid min-w-0 gap-1">
            {rows.map(({ name, sources }) => (
              <div
                key={name}
                className="flex min-w-0 flex-wrap items-center gap-2 rounded-shape-control bg-surface-container px-2 py-1"
              >
                <dt className="min-w-0 text-label-large font-semibold">{name}</dt>
                <dd className="flex min-w-0 flex-wrap items-center gap-1 text-body-small">
                  <span className="text-on-surface-variant">uses</span>
                  {sources.map((n) => (
                    <span
                      className="min-w-0 rounded-shape-control bg-primary-container px-2 py-1 text-on-primary-container"
                      key={n}
                    >
                      {n}
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-body-small text-on-surface-variant">Health and redundancy unknown.</p>
        </>
      )}
    </section>
  )
}
