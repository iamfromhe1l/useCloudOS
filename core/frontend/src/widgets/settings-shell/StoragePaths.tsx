import { backingPaths, type Inventory } from '@/entities/storage'
import { Icon, PillButton } from '@/shared/ui'

type Paths = NonNullable<ReturnType<typeof backingPaths>>

export function locationTitle({ system, data }: Paths['locations'][number]) {
  return system ? (data ? 'System and Data' : 'System') : 'Data'
}

function Route({ title, path }: { title: string; path: Paths['system'] }) {
  return (
    <div className="grid min-w-0 content-start gap-1 rounded-shape-control bg-surface-container p-2 @max-[10rem]:px-1">
      <h5 className="text-label-large font-semibold">
        {title}
        {path.chain.length > 1 && (
          <span className="text-body-small font-normal text-on-surface-variant">
            {' '}
            · Example path
          </span>
        )}
      </h5>
      <ul className="grid gap-1 text-body-small">
        {path.chain.length > 1 && (
          <li>
            <code>{path.chain.join(' → ')}</code>
          </li>
        )}
        {!!path.disks.length && (
          <li className="font-semibold">
            Observed {path.disks.length === 1 ? 'disk' : 'disks'} ·{' '}
            <code>{path.disks.join(', ')}</code>
          </li>
        )}
        {!!path.unresolved.length && (
          <li>
            Unknown beyond <code>{path.unresolved.join(', ')}</code>
          </li>
        )}
      </ul>
    </div>
  )
}

export function StoragePaths({
  reading,
  stale,
  choose,
}: {
  reading: Inventory
  stale: boolean
  choose: (name: string) => void
}) {
  const paths = backingPaths(reading, stale)
  if (!paths)
    return <p className="text-body-small text-on-surface-variant">Backing disks unknown</p>
  const { common, complete, system, data } = paths
  const same = system.root === data.root
  return (
    <details className="min-w-0">
      <summary className="cursor-pointer rounded-shape-control bg-surface-container-high p-2 text-label-large focus-visible:outline-2 focus-visible:outline-primary">
        <span className="font-semibold">Disk paths</span>
        <span className="mt-1 flex min-w-0 items-start gap-2 text-body-small">
          {!!common.length && (
            <span className="hidden shrink-0 @min-[14rem]:flex">
              <Icon name="hardDrive" className="mt-0.5 size-4" />
            </span>
          )}
          <span>
            {common.length ? (
              <>
                {common.length === 1 ? 'Shared disk' : 'Shared disks'} ·{' '}
                <code>{common.slice(0, 2).join(', ')}</code>
                {common.length > 2 ? ' +' + (common.length - 2) : ''}
              </>
            ) : complete ? (
              'No common observed disks found'
            ) : (
              'Overlap unknown'
            )}
            {!complete && ' · Incomplete paths'}
          </span>
        </span>
      </summary>
      <div className="mt-1 grid min-w-0 gap-1 @md:grid-cols-2">
        <Route title={same ? 'System and data' : 'System'} path={system} />
        {!same && <Route title="Data" path={data} />}
      </div>
      {common.length > 2 && (
        <p className="mt-1 text-body-small">
          Shared disks · <code>{common.join(', ')}</code>
        </p>
      )}
      {paths.locations.length > 0 && (
        <fieldset className="mt-2 flex min-w-0 flex-wrap gap-2">
          <legend className="mb-1 text-label-large">Select for drive health</legend>
          {paths.locations.map((disk) => (
            <PillButton
              key={disk.name}
              tone="tonal"
              className="@max-[10rem]:px-1"
              onClick={() => choose(disk.name)}
            >
              <span>
                {locationTitle(disk)} · <bdi>{disk.name}</bdi>
              </span>
            </PillButton>
          ))}
        </fieldset>
      )}
    </details>
  )
}
