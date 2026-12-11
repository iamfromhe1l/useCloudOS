import { useState } from 'react'

import { Icon, StatusChip, TonalSurface } from '@/shared/ui'
import { SegmentedControl } from '@/shared/ui/selection'

const screens = [
  { value: 'home', label: 'Home example' },
  { value: 'files', label: 'Shared files' },
  { value: 'empty', label: 'Empty folder' },
] as const
type Screen = (typeof screens)[number]['value']

const documents = [
  { name: 'Holiday ideas', kind: 'Example folder', marker: 'folder' },
  { name: 'Weekend shopping list.txt', kind: 'Example text file', marker: 'TXT' },
  { name: 'School dates.pdf', kind: 'Example document', marker: 'PDF' },
] as const

export function HouseholdMemberPreview() {
  const [screen, setScreen] = useState<Screen>('home')
  const label = screens.find(({ value }) => value === screen)!.label

  return (
    <section aria-label="Family member preview" className="mx-auto max-w-2xl min-w-0 space-y-4">
      <header className="space-y-2">
        <h2 className="text-title-large font-semibold">What might a family member see?</h2>
        <TonalSurface className="flex items-start gap-3">
          <Icon name="info" className="size-5 shrink-0 text-on-surface-variant" />
          <p className="text-body-small text-on-surface-variant">
            Fictional illustrations only. These screens are not a real account view or a check of
            who can see anything. No household data is read and no settings are changed.
          </p>
        </TonalSurface>
      </header>
      <div className="space-y-2">
        <p className="text-label-medium text-on-surface-variant">Choose an illustrated screen</p>
        <SegmentedControl
          label="Illustrated screen"
          options={screens}
          value={screen}
          onChange={setScreen}
        />
      </div>
      <p role="status" className="sr-only">
        Showing {label}.
      </p>
      <TonalSurface role="group" aria-label="Illustrated family view" className="space-y-3">
        <StatusChip tone="neutral">Read-only example</StatusChip>
        {screen === 'home' ? (
          <>
            <h3 className="text-title-medium font-semibold">Home</h3>
            <p className="text-body-medium">
              A familiar starting place for everyday household documents.
            </p>
            <div className="flex items-start gap-3 rounded-shape-medium bg-surface p-3">
              <Icon name="folder" className="size-8 shrink-0 text-primary" />
              <div className="min-w-0 space-y-1">
                <h4 className="text-label-large">Files</h4>
                <p className="text-body-small text-on-surface-variant">
                  Look around shared folders and find familiar documents.
                </p>
              </div>
            </div>
            <p className="text-body-small text-on-surface-variant">
              This card is an illustration, not an app launcher. The examples do not show a
              household&apos;s actual applications.
            </p>
          </>
        ) : (
          <>
            <h3 className="text-title-medium font-semibold">Files</h3>
            <p className="text-body-small [overflow-wrap:anywhere] text-on-surface-variant">
              Example location: Shared storage / Family documents
              {screen === 'empty' ? ' / New folder' : ''}
            </p>
            {screen === 'files' ? (
              <ul
                aria-label="Fictional folder contents"
                className="divide-y divide-outline-variant rounded-shape-medium bg-surface px-3"
              >
                {documents.map(({ name, kind, marker }) => (
                  <li key={name} className="flex items-center gap-3 py-3">
                    {marker === 'folder' ? (
                      <Icon name="folder" className="size-8 shrink-0 p-1 text-on-surface-variant" />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="text-label-small flex size-8 shrink-0 items-center justify-center rounded-shape-small bg-secondary-container text-on-secondary-container"
                      >
                        {marker}
                      </span>
                    )}
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <p className="text-body-medium">{name}</p>
                      <p className="text-body-small text-on-surface-variant">{kind}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-1 rounded-shape-medium bg-surface p-3">
                <h4 className="text-label-large">No example files in this folder</h4>
                <p className="text-body-small text-on-surface-variant">
                  Other folders may be different. This does not tell us whether any real files
                  exist.
                </p>
              </div>
            )}
            <p className="text-body-small text-on-surface-variant">
              Nothing here can be opened, copied, saved or shared. Only the illustrated screen
              changes.
            </p>
          </>
        )}
      </TonalSurface>
    </section>
  )
}
