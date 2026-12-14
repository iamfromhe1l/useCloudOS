import { useState } from 'react'

import { EmptyState, StatusChip, TonalSurface } from '@/shared/ui'
import { SegmentedControl, Switch } from '@/shared/ui/selection'

import {
  availabilityPresentation,
  CURATED_SETUP_PROFILES,
  DEFAULT_SETUP_PROFILE,
  initialSelection,
  resolveProfile,
  resolveRecommendations,
  SETUP_PROFILES,
} from './profiles'

export function ProfilePreview({
  initialProfileId,
  mode = 'illustration',
}: {
  initialProfileId?: string
  mode?: 'illustration' | 'store'
}) {
  const illustration = mode === 'illustration'
  const [profileId, setProfileId] = useState<string>(() => {
    const match = CURATED_SETUP_PROFILES.find((profile) => profile.id === initialProfileId)
    return match ? match.id : illustration ? DEFAULT_SETUP_PROFILE.id : ''
  })
  const profile = CURATED_SETUP_PROFILES.find((candidate) => candidate.id === profileId)
  const fixture = illustration
    ? SETUP_PROFILES.find((candidate) => candidate.id === profileId)
    : undefined
  const entries = profile ? resolveRecommendations(profile) : []
  const fixtureEntries = fixture ? resolveProfile(fixture) : []
  const [selected, setSelected] = useState<ReadonlySet<string>>(() =>
    fixture ? initialSelection(fixture) : new Set(),
  )

  const selectProfile = (nextId: string) => {
    const next = CURATED_SETUP_PROFILES.find((candidate) => candidate.id === nextId)
    if (!next) return
    setProfileId(next.id)
    const nextFixture = illustration
      ? SETUP_PROFILES.find((candidate) => candidate.id === next.id)
      : undefined
    setSelected(nextFixture ? initialSelection(nextFixture) : new Set())
  }

  const toggle = (appId: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(appId)
      else next.delete(appId)
      return next
    })
  }

  const selectedCount = fixtureEntries.filter((entry) => selected.has(entry.application.id)).length

  return (
    <section aria-label="Setup profile preview" className="mx-auto max-w-3xl min-w-0 space-y-4">
      <header>
        <h2 className="text-title-large font-semibold">Setup profile preview</h2>
        <p className="mt-1 text-body-small text-on-surface-variant">
          Read-only preview of suggested applications. Nothing is installed, applied or removed.
        </p>
        <p className="mt-2 text-body-small wrap-anywhere text-on-surface-variant">
          {illustration
            ? 'Synthetic preview data. Availability is not a live registry result, and selecting an entry does not install, apply or change permissions.'
            : 'Optional local suggestions, not a live catalog. Package availability and installed status are unknown. Return to Store to review each package separately.'}
        </p>
      </header>

      <SegmentedControl
        label="Setup profile"
        value={profileId}
        options={CURATED_SETUP_PROFILES.map((candidate) => ({
          value: candidate.id,
          label: candidate.label,
        }))}
        onChange={selectProfile}
      />

      {!profile ? (
        <EmptyState
          title="Choose a setup profile"
          message="Compare Family and Home Server. You can leave without choosing either."
        />
      ) : (
        <>
          <TonalSurface className="space-y-2">
            <h3 className="text-title-medium font-semibold wrap-anywhere">{profile.label}</h3>
            <p className="text-body-medium wrap-anywhere text-on-surface-variant">
              {profile.tagline}
            </p>
            {!illustration && (
              <p className="text-body-small text-on-surface-variant">{profile.guidance}</p>
            )}
            <p role="status" aria-live="polite" className="text-body-small text-on-surface-variant">
              {illustration
                ? `${selectedCount} of ${entries.length} suggested applications selected`
                : `${profile.label} · ${entries.length} suggested applications`}
            </p>
          </TonalSurface>

          <div className="space-y-3">
            {entries.map((application) => {
              const example = fixtureEntries.find(
                (entry) => entry.application.id === application.id,
              )
              const presentation = example
                ? availabilityPresentation(example.availability)
                : undefined
              const selectable = example?.availability === 'available'
              const appId = application.id
              return (
                <TonalSurface
                  key={appId}
                  role="group"
                  aria-label={application.name}
                  className="space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="text-title-medium font-semibold wrap-anywhere">
                        {application.name}
                      </h4>
                      <p className="text-body-small wrap-anywhere text-on-surface-variant">
                        {application.description}
                      </p>
                    </div>
                    {illustration && presentation && (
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
                              label={`Include ${application.name}`}
                              checked={selected.has(appId)}
                              disabled={!selectable}
                              onCheckedChange={(checked) => toggle(appId, checked)}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  {illustration && presentation && (
                    <p className="text-body-small wrap-anywhere text-on-surface-variant">
                      {presentation.note}
                    </p>
                  )}
                </TonalSurface>
              )
            })}
          </div>
        </>
      )}
    </section>
  )
}
