import { useEffect, useRef, useState } from 'react'

import { useApplicationRegistry, useCatalog } from '@/entities/application'
import { CURATED_SETUP_PROFILES, resolveRecommendations } from '@/features/profile-preview'
import { EmptyState, Icon, PillButton, TonalSurface } from '@/shared/ui'
import { SegmentedControl, Switch } from '@/shared/ui/selection'

import { CatalogDetail } from './CatalogDetail'
import { rememberPlanPackage } from './plan-package-focus'
import { setupProgress } from './setup-progress'
import { SetupPlanReviewRow } from './SetupPlanReviewRow'
import { SetupProgressPanel } from './SetupProgressPanel'
import { unique } from './version-check'

export interface SetupPlan {
  profileId: string
  selected: string[]
  reviewing: boolean
  preferred?: string
}

export function StoreProfileView({
  back,
  plan,
  setPlan,
}: {
  back: () => void
  plan: SetupPlan
  setPlan: (plan: SetupPlan) => void
}) {
  const catalog = useCatalog()
  const registry = useApplicationRegistry()
  const [detailId, setDetailId] = useState<string | null>(null)
  const [returnId, setReturnId] = useState<string | null>(null)
  const candidate =
    detailId && setupProgress(catalog.data, registry.data).step(detailId).offered
      ? catalog.data?.applications.find((app) => app.manifest.metadata.id === detailId)
      : undefined
  const backToPlan = () => {
    setReturnId(detailId)
    setDetailId(null)
  }
  useEffect(() => {
    if (detailId && !candidate) {
      setReturnId(detailId)
      setDetailId(null)
    }
  }, [detailId, candidate])
  return candidate ? (
    <CatalogDetail candidate={candidate} back={backToPlan} backLabel="Back to setup plan" />
  ) : (
    <SetupPlanView
      back={back}
      plan={plan}
      setPlan={setPlan}
      openPackage={setDetailId}
      returnId={returnId}
      catalog={catalog}
      registry={registry}
    />
  )
}

function SetupPlanView({
  back,
  plan,
  setPlan,
  openPackage,
  returnId,
  registry,
  catalog,
}: {
  back: () => void
  plan: SetupPlan
  setPlan: (plan: SetupPlan) => void
  openPackage: (id: string) => void
  returnId: string | null
  registry: ReturnType<typeof useApplicationRegistry>
  catalog: ReturnType<typeof useCatalog>
}) {
  const backRef = useRef<HTMLButtonElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const packageRefs = useRef(new Map<string, HTMLButtonElement>())
  const profile = CURATED_SETUP_PROFILES.find((candidate) => candidate.id === plan.profileId)
  const entries = profile ? resolveRecommendations(profile) : []
  const selected = entries.filter((app) => plan.selected.includes(app.id))
  const progress = setupProgress(
    catalog.isSuccess && catalog.fetchStatus === 'idle' ? catalog.data : undefined,
    registry.isSuccess && registry.fetchStatus === 'idle' ? registry.data : undefined,
  )
  const { registryConfirmed, catalogConfirmed, step } = progress
  const retained =
    catalogConfirmed && registryConfirmed ? undefined : unique(catalog.data?.applications ?? [])
  const pending = selected.filter((app) => step(app.id).action)
  const next =
    pending.find((app) => app.id === plan.preferred) ??
    pending.find((app) => step(app.id).action === 'install') ??
    pending[0]
  const following =
    next && pending.length > 1 ? pending[(pending.indexOf(next) + 1) % pending.length] : undefined

  useEffect(() => {
    if (returnId) (packageRefs.current.get(returnId) ?? headingRef.current)?.focus()
    else backRef.current?.focus()
  }, [returnId])

  const review = (reviewing: boolean) => {
    setPlan({ ...plan, preferred: undefined, reviewing })
    // The heading remains mounted across steps and is the next reading location.
    headingRef.current?.focus()
  }

  return (
    <div className="@container/setup mx-auto max-w-4xl min-w-0 space-y-4 wrap-anywhere">
      <PillButton
        ref={backRef}
        tone="quiet"
        className="@max-[17rem]/setup:px-0"
        onClick={back}
        icon={<Icon name="arrowBack" className="hidden size-5 @min-[17rem]/setup:block" />}
      >
        All applications
      </PillButton>
      <section aria-label="Setup plan" className="space-y-3">
        <header>
          <h2 ref={headingRef} tabIndex={-1} className="text-title-large font-semibold">
            {plan.reviewing ? 'Review your setup plan' : 'Choose your setup plan'}
          </h2>
          <p className="mt-1 text-body-small text-on-surface-variant">
            {plan.reviewing
              ? 'Review one app at a time. Installed apps may still need setup.'
              : 'Optional · Choose what you need. Nothing installs automatically.'}
          </p>
        </header>
        {!plan.reviewing ? (
          <>
            <p className="text-body-small text-on-surface-variant">
              Changing profiles clears your choices.
            </p>
            <SegmentedControl
              label="Setup profile"
              value={plan.profileId}
              options={CURATED_SETUP_PROFILES.map(({ id, label }) => ({ value: id, label }))}
              onChange={(profileId) => setPlan({ profileId, selected: [], reviewing: false })}
            />
            {!profile ? (
              <EmptyState
                title="Choose a setup profile"
                message="Compare Family and Home Server. You can leave without choosing either."
              />
            ) : (
              <>
                <TonalSurface className="space-y-2 @max-[17rem]/setup:px-1">
                  <h3 className="text-title-medium font-semibold">{profile.label}</h3>
                  <p className="text-body-medium">{profile.tagline}</p>
                  <p className="text-body-small text-on-surface-variant">{profile.guidance}</p>
                </TonalSurface>
                <TonalSurface className="divide-y divide-outline-variant py-0 @max-[17rem]/setup:px-1">
                  {entries.map((app) => (
                    <div
                      key={app.id}
                      role="group"
                      aria-label={app.name}
                      className="min-w-0 space-y-1 py-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h4 className="min-w-0 text-title-medium font-semibold wrap-anywhere">
                          {app.name}
                        </h4>
                        <Switch
                          label={'Include ' + app.name}
                          checked={plan.selected.includes(app.id)}
                          onCheckedChange={(checked) =>
                            setPlan({
                              ...plan,
                              selected: checked
                                ? [...plan.selected, app.id]
                                : plan.selected.filter((id) => id !== app.id),
                            })
                          }
                        />
                      </div>
                      <p className="text-body-small text-on-surface-variant">{app.description}</p>
                      <p className="text-label-large text-primary">
                        {!registryConfirmed
                          ? 'Installed status unknown'
                          : step(app.id).installed
                            ? 'Installed'
                            : 'Not installed'}{' '}
                        · {step(app.id).note}
                      </p>
                    </div>
                  ))}
                </TonalSurface>
                <p role="status" className="text-body-small">
                  {selected.length} of {entries.length} suggested applications selected
                </p>
                <PillButton tone="primary" onClick={() => review(true)}>
                  Review plan
                </PillButton>
              </>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-title-medium">{profile?.label}</p>
              <PillButton tone="quiet" onClick={() => review(false)}>
                Edit choices
              </PillButton>
            </div>
            {selected.length === 0 ? (
              <EmptyState
                title="No apps selected"
                message="That is fine. You can edit your choices or return to Store to browse on your own."
              />
            ) : (
              <>
                <SetupProgressPanel
                  selected={selected}
                  next={next?.name}
                  progress={progress}
                  catalog={catalog}
                  registry={registry}
                />
                <TonalSurface className="divide-y divide-outline-variant py-0 @max-[17rem]/setup:px-1">
                  {selected.map((app) => (
                    <SetupPlanReviewRow
                      key={app.id}
                      app={app}
                      registryConfirmed={registryConfirmed}
                      step={step(app.id)}
                      next={app === next}
                      retained={!!retained?.has(app.id)}
                      checking={catalog.isFetching || registry.isFetching}
                      deferRef={rememberPlanPackage(packageRefs, headingRef, 'defer:' + app.id)}
                      defer={
                        app === next && following
                          ? () => {
                              setPlan({ ...plan, preferred: following.id })
                              packageRefs.current.get(following.id)?.focus()
                            }
                          : undefined
                      }
                      reviewRef={rememberPlanPackage(packageRefs, headingRef, app.id)}
                      onReview={() => openPackage(app.id)}
                    />
                  ))}
                </TonalSurface>
              </>
            )}
          </>
        )}
      </section>
    </div>
  )
}
