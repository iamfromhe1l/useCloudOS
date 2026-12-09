import { useState } from 'react'

import { StatusChip, TonalSurface } from '@/shared/ui'
import { SegmentedControl, Switch } from '@/shared/ui/selection'

import {
  availabilityPresentation,
  DEFAULT_SETUP_PROFILE,
  initialSelection,
  resolveProfile,
  SETUP_PROFILES,
} from './profiles'

export function ProfilePreview({ initialProfileId }: { initialProfileId?: string }) {
  const [profileId, setProfileId] = useState<string>(() => {
    const match = SETUP_PROFILES.find((profile) => profile.id === initialProfileId)
    return match ? match.id : DEFAULT_SETUP_PROFILE.id
  })
  const profile =
    SETUP_PROFILES.find((candidate) => candidate.id === profileId) ?? DEFAULT_SETUP_PROFILE
  const entries = resolveProfile(profile)
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => initialSelection(profile))

  const selectProfile = (nextId: string) => {
    const next = SETUP_PROFILES.find((candidate) => candidate.id === nextId)
    if (!next) return
    setProfileId(next.id)
    setSelected(initialSelection(next))
  }

  const toggle = (appId: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(appId)
      else next.delete(appId)
      return next
    })
  }

  const selectedCount = entries.filter((entry) => selected.has(entry.application.id)).length

  return (
    <section aria-label="Setup profile preview" className="mx-auto max-w-3xl min-w-0 space-y-4">
      <header>
        <h2 className="text-title-large font-semibold">Setup profile preview</h2>
        <p className="mt-1 text-body-small text-on-surface-variant">
          Read-only preview of suggested applications. Nothing is installed, applied or removed.
        </p>
        <p className="mt-2 text-body-small wrap-anywhere text-on-surface-variant">
          Synthetic preview data. Availability is not a live registry result, and selecting an entry
          does not install, apply or change permissions.
        </p>
      </header>

      <SegmentedControl
        label="Setup profile"
        value={profileId}
        options={SETUP_PROFILES.map((candidate) => ({
          value: candidate.id,
          label: candidate.label,
        }))}
        onChange={selectProfile}
      />

      <TonalSurface className="space-y-2">
        <h3 className="text-title-medium font-semibold wrap-anywhere">{profile.label}</h3>
        <p className="text-body-medium wrap-anywhere text-on-surface-variant">{profile.tagline}</p>
        <p role="status" aria-live="polite" className="text-body-small text-on-surface-variant">
          {selectedCount} of {entries.length} suggested applications selected
        </p>
      </TonalSurface>

      <div className="space-y-3">
        {entries.map((entry) => {
          const presentation = availabilityPresentation(entry.availability)
          const selectable = entry.availability === 'available'
          const appId = entry.application.id
          return (
            <TonalSurface
              key={appId}
              role="group"
              aria-label={entry.application.name}
              className="space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="text-title-medium font-semibold wrap-anywhere">
                    {entry.application.name}
                  </h4>
                  <p className="text-body-small wrap-anywhere text-on-surface-variant">
                    {entry.application.description}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <StatusChip tone={presentation.tone}>{presentation.label}</StatusChip>
                  <div className="flex items-center gap-2">
                    {!selectable && (
                      <span className="text-label-medium text-on-surface-variant">
                        Selection unavailable
                      </span>
                    )}
                    <div className={selectable ? undefined : 'opacity-60'}>
                      <Switch
                        label={`Include ${entry.application.name}`}
                        checked={selected.has(appId)}
                        disabled={!selectable}
                        onCheckedChange={(checked) => toggle(appId, checked)}
                      />
                    </div>
                  </div>
                </div>
              </div>
              <p className="text-body-small wrap-anywhere text-on-surface-variant">
                {presentation.note}
              </p>
            </TonalSurface>
          )
        })}
      </div>
    </section>
  )
}
