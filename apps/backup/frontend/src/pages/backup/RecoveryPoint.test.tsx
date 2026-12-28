import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import type { Job } from '@/shared/api'

import { BackupRestore } from './BackupRestore'
import { succeeded } from './testHelpers'

function render({
  snapshots,
  selected,
  blocked = '',
  inventoryBlocked = false,
}: {
  snapshots: Job[]
  selected: string
  blocked?: string
  inventoryBlocked?: boolean
}) {
  return renderToStaticMarkup(
    <BackupRestore
      planId="plan"
      state={{ source: 'documents', jobs: snapshots }}
      inventoryBlocked={inventoryBlocked}
      snapshots={snapshots}
      selected={selected}
      repositoryBlockedReason={blocked}
      setSelected={() => {}}
      surface=""
    />,
  )
}
it('offers pairing only for one confirmed point, never for a blocked or ambiguous selection', () => {
  const selected = 'a'.repeat(64)
  const snapshot = succeeded('2026-12-01T10:00:00Z', selected)
  expect(render({ snapshots: [snapshot], selected })).toContain('Check app inventory')
  for (const options of [
    { snapshots: [snapshot], selected, inventoryBlocked: true },
    { snapshots: [snapshot], selected, blocked: 'Unavailable' },
    { snapshots: [snapshot, snapshot], selected },
    { snapshots: [{ ...snapshot, time: 'unknown' }], selected },
    { snapshots: [snapshot], selected: 'b'.repeat(64) },
    { snapshots: [snapshot], selected: '' },
  ])
    expect(render(options)).not.toContain('Check app inventory')
})

it.each(['2026-02-31T09:00:00Z', '2026-02-28T24:00:00Z', '2026-02-28T09:00:00'])(
  'blocks inventory pairing before normalizing invalid UTC time %s',
  (time) => {
    const selected = 'a'.repeat(64)
    const html = render({ snapshots: [succeeded(time, selected)], selected })
    expect(html).not.toContain('Check app inventory')
    expect(html).toContain('Inventory check unavailable')
  },
)

it('accepts confirmed UTC points with fractional seconds', () => {
  const selected = 'a'.repeat(64)
  const snapshots = [succeeded('2026-02-28T09:00:00.123456789Z', selected)]
  expect(render({ snapshots, selected })).toContain('Check app inventory')
})
