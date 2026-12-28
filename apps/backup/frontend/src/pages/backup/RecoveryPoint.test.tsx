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
