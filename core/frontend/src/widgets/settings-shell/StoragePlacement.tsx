import { type Inventory, placement } from '@/entities/storage'
import { Icon, StatusChip } from '@/shared/ui'

import { StoragePaths } from './StoragePaths'

const labels = {
  same: 'Same mount',
  sharedDevice: 'Same device · two mounts',
  sharedDisk: 'Same parent disk',
  distinct: 'Different reported disks',
  virtual: 'Virtual mapping',
  unknown: 'Placement unknown',
}

export function StoragePlacement({
  reading,
  stale,
  choose,
}: {
  reading: Inventory
  stale: boolean
  choose: (name: string) => void
}) {
  const { relation, system, data } = placement(reading, stale)
  return (
    <section
      aria-label="Storage placement"
      className="grid min-w-0 gap-2 rounded-shape-panel-inner bg-surface p-3 @max-[10rem]:-mx-2 @max-[10rem]:px-1"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-title-medium font-semibold">Storage placement</h4>
        <StatusChip tone={relation === 'unknown' || relation === 'virtual' ? 'neutral' : 'info'}>
          {labels[relation]}
        </StatusChip>
      </div>
      <dl className="grid min-w-0 gap-1 @md:grid-cols-2">
        {(
          [
            ['System', '/', system],
            ['Data', '/data', data],
          ] as const
        ).map(([title, path, location]) => (
          <div
            key={title}
            className="min-w-0 rounded-shape-control bg-surface-container p-3 @max-[10rem]:px-1"
          >
            <dt className="flex flex-wrap items-center gap-2 text-label-large text-on-surface-variant">
              <Icon name="hardDrive" className="size-4" />
              <span>
                {title} <code>{path}</code>
              </span>
            </dt>
            <dd className="mt-1 text-title-medium font-semibold">
              {location?.device.name ?? 'Device unknown'}
              {location?.disk && location.device !== location.disk && (
                <span className="text-body-small font-normal text-on-surface-variant">
                  {' '}
                  · on {location.disk.name}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <StoragePaths reading={reading} stale={stale} choose={choose} />
      <p className="text-body-small text-on-surface-variant">
        {!stale &&
          !reading.partial &&
          reading.root_mount_relation === 'different' &&
          'Separate mounts. '}
        Separate hardware and backup protection are unconfirmed.
      </p>
      <p className="text-body-small">
        <strong>Not reported</strong> · App data and backup destination
      </p>
    </section>
  )
}
