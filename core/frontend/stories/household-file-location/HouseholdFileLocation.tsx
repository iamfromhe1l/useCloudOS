import { useState } from 'react'

import { Icon, InfoRow, StatusChip, TonalSurface } from '@/shared/ui'
import { SegmentedControl } from '@/shared/ui/selection'

type Example = {
  name: string
  location: { kind: 'known'; folder: string } | { kind: 'unknown' }
  backup: { kind: 'recorded'; date: string; label: string } | { kind: 'unknown' }
}

const examples = {
  calendar: {
    name: 'Family calendar.pdf',
    location: { kind: 'known', folder: 'Shared storage / Household / Planning' },
    backup: {
      kind: 'recorded',
      date: '2026-12-09T18:00:00Z',
      label: '9 December 2026, 18:00 UTC',
    },
  },
  recipes: {
    name: 'Weekend recipe notes.txt',
    location: { kind: 'known', folder: 'Shared storage / Household / Recipes' },
    backup: { kind: 'unknown' },
  },
  timetable: {
    name: 'School timetable.pdf',
    location: { kind: 'unknown' },
    backup: {
      kind: 'recorded',
      date: '2026-12-08T18:00:00Z',
      label: '8 December 2026, 18:00 UTC',
    },
  },
} satisfies Record<string, Example>

type ExampleId = keyof typeof examples

const options = [
  { value: 'calendar', label: 'Calendar' },
  { value: 'recipes', label: 'Recipes' },
  { value: 'timetable', label: 'Timetable' },
] as const

export function HouseholdFileLocation() {
  const [selected, setSelected] = useState<ExampleId>('calendar')
  const example: Example = examples[selected]
  const locationKnown = example.location.kind === 'known'
  const backupRecorded = example.backup.kind === 'recorded'

  return (
    <section aria-label="Where is my file?" className="mx-auto max-w-2xl min-w-0 space-y-4">
      <header className="space-y-2">
        <h2 className="text-title-large font-semibold">Where is my file?</h2>
        <p className="text-body-medium text-on-surface-variant">
          See how a familiar document’s folder and last known backup might be explained.
        </p>
        <TonalSurface className="flex items-start gap-3">
          <Icon name="info" className="size-5 shrink-0 text-on-surface-variant" />
          <p className="text-body-small text-on-surface-variant">
            Fictional examples only. This preview does not search files, read your storage, check
            backups or perform any file action.
          </p>
        </TonalSurface>
      </header>
      <div className="space-y-2">
        <p className="text-label-medium text-on-surface-variant">Choose a fictional document</p>
        <SegmentedControl
          label="Fictional document"
          options={options}
          value={selected}
          onChange={setSelected}
        />
      </div>
      <p role="status" className="sr-only">
        Showing {example.name}. Location {locationKnown ? 'recorded' : 'unknown'}. Last known backup{' '}
        {backupRecorded ? 'recorded' : 'unknown'}.
      </p>
      <TonalSurface role="group" aria-label="Example document" className="space-y-4">
        <div className="space-y-1">
          <p className="text-label-medium text-on-surface-variant">Fictional document</p>
          <h3 className="text-title-medium font-semibold [overflow-wrap:anywhere]">
            {example.name}
          </h3>
        </div>
        <div className="space-y-2">
          <h4 className="flex items-center gap-2 text-label-large">
            <Icon name="folder" className="size-5 shrink-0" />
            Last known location
          </h4>
          {example.location.kind === 'known' ? (
            <>
              <p className="text-body-medium [overflow-wrap:anywhere]">{example.location.folder}</p>
              <p className="text-body-small text-on-surface-variant">
                The example records this folder, not a live location.
              </p>
            </>
          ) : (
            <>
              <StatusChip tone="neutral">Location unknown</StatusChip>
              <p className="text-body-small text-on-surface-variant">
                No location was supplied. This does not mean the document is missing.
              </p>
            </>
          )}
        </div>
        <div className="space-y-2 border-t border-outline-variant pt-4">
          <h4 className="flex items-center gap-2 text-label-large">
            <Icon name="backup" className="size-5 shrink-0" />
            Last known backup
          </h4>
          {example.backup.kind === 'recorded' ? (
            <>
              <StatusChip tone="info">Example copy recorded</StatusChip>
              <dl>
                <InfoRow
                  label="Recorded at"
                  value={<time dateTime={example.backup.date}>{example.backup.label}</time>}
                />
              </dl>
              <p className="text-body-small text-on-surface-variant">
                The example record includes this document. It does not confirm that the copy is
                current or that a restore would work.
              </p>
            </>
          ) : (
            <>
              <StatusChip tone="neutral">Backup status unknown</StatusChip>
              <p className="text-body-small text-on-surface-variant">
                No backup record was supplied for this document. This does not mean no backup
                exists.
              </p>
            </>
          )}
        </div>
      </TonalSurface>
    </section>
  )
}
