import { useEffect, useRef, useState } from 'react'

import { useApplicationRegistry, useCatalog } from '@/entities/application'
import { CURATED_SETUP_PROFILES, resolveRecommendations } from '@/features/profile-preview'
import { EmptyState, Icon, PillButton, TonalSurface } from '@/shared/ui'
import { SegmentedControl, Switch } from '@/shared/ui/selection'

import { CatalogDetail } from './CatalogDetail'
import { rememberPlanPackage } from './plan-package-focus'

export interface SetupPlan {
  profileId: string
  selected: string[]
  reviewing: boolean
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
  const candidate = catalog.data?.applications.find((app) => app.manifest.metadata.id === detailId)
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
  const registryConfirmed = registry.isSuccess && registry.fetchStatus === 'idle'
  const catalogConfirmed = catalog.isSuccess && catalog.fetchStatus === 'idle'
  const installed = new Set(registry.data?.applications.map((app) => app.manifest.metadata.id))
  const offered = new Set(catalog.data?.applications.map((app) => app.manifest.metadata.id))
  const installedCount = selected.filter((app) => installed.has(app.id)).length
  useEffect(() => {
    if (returnId) (packageRefs.current.get(returnId) ?? headingRef.current)?.focus()
    else backRef.current?.focus()
  }, [returnId])

  const review = (reviewing: boolean) => {
    setPlan({ ...plan, reviewing })
    // The heading remains mounted across steps and is the next reading location.
    headingRef.current?.focus()
  }

  return (
    <div className="mx-auto max-w-4xl min-w-0 space-y-5 p-4 sm:p-8">
      <PillButton
        ref={backRef}
        tone="quiet"
        onClick={back}
        icon={<Icon name="arrowBack" className="size-5" />}
      >
        All applications
      </PillButton>
      <section aria-label="Setup plan" className="space-y-4">
        <header>
          <h2 ref={headingRef} tabIndex={-1} className="text-title-large font-semibold">
            {plan.reviewing ? 'Review your setup plan' : 'Choose your setup plan'}
          </h2>
          <p className="mt-1 text-body-small text-on-surface-variant">
            Optional suggestions for your cloud. Nothing is installed or removed by this plan. Your
            choices stay in Store until you leave Store.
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
                <TonalSurface className="space-y-2">
                  <h3 className="text-title-medium font-semibold">{profile.label}</h3>
                  <p className="text-body-medium">{profile.tagline}</p>
                  <p className="text-body-small text-on-surface-variant">{profile.guidance}</p>
                </TonalSurface>
                {entries.map((app) => (
                  <TonalSurface
                    key={app.id}
                    role="group"
                    aria-label={app.name}
                    className="space-y-2"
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
                  </TonalSurface>
                ))}
                <p role="status" className="text-body-small">
                  {selected.length} of {entries.length} suggested applications selected
                </p>
                <PillButton onClick={() => review(true)}>Review plan</PillButton>
              </>
            )}
          </>
        ) : (
          <>
            <p className="text-title-medium">{profile?.label}</p>
            <PillButton onClick={() => review(false)}>Edit choices</PillButton>
            {selected.length === 0 ? (
              <EmptyState
                title="No apps selected"
                message="That is fine. You can edit your choices or return to Store to browse on your own."
              />
            ) : (
              <>
                <p role="status" className="text-body-medium">
                  {registryConfirmed
                    ? `${installedCount} of ${selected.length} installed · ${selected.length - installedCount} not installed`
                    : `${selected.length} selected · installed status unknown`}
                </p>
                <p className="text-body-small text-on-surface-variant">
                  Installed status only describes the package in the registry, not whether it is
                  running or configured. Open each available package to review it separately using
                  the normal Store flow.
                </p>
                <TonalSurface className="space-y-2">
                  {!registryConfirmed && <p>Installed apps are not confirmed.</p>}
                  <PillButton
                    aria-disabled={registry.isFetching || undefined}
                    onClick={() => {
                      if (!registry.isFetching) void registry.refetch()
                    }}
                  >
                    Refresh installed apps
                  </PillButton>

                  {!catalogConfirmed && <p>Catalog availability is unknown.</p>}
                  <PillButton
                    aria-disabled={catalog.isFetching || undefined}
                    onClick={() => {
                      if (!catalog.isFetching) void catalog.refetch()
                    }}
                  >
                    Refresh catalog
                  </PillButton>
                </TonalSurface>
                {selected.map((app) => (
                  <TonalSurface
                    key={app.id}
                    role="group"
                    aria-label={app.name}
                    className="space-y-2"
                  >
                    <h3 className="text-title-medium font-semibold">{app.name}</h3>
                    <p className="text-body-small text-on-surface-variant">{app.description}</p>
                    <p className="text-label-large">
                      {!registryConfirmed
                        ? 'Installed status unknown'
                        : installed.has(app.id)
                          ? 'Installed'
                          : 'Not installed'}
                    </p>
                    {offered.has(app.id) ? (
                      <PillButton
                        ref={rememberPlanPackage(packageRefs, headingRef, app.id)}
                        aria-disabled={!catalogConfirmed || undefined}
                        onClick={() => {
                          if (catalogConfirmed) openPackage(app.id)
                        }}
                      >
                        Review {app.name} in Store
                      </PillButton>
                    ) : null}
                    {(!catalogConfirmed || !offered.has(app.id)) && (
                      <p className="text-body-small text-on-surface-variant">
                        {catalogConfirmed
                          ? 'Not offered in the current catalog.'
                          : 'Catalog availability unknown.'}
                      </p>
                    )}
                  </TonalSurface>
                ))}
              </>
            )}
          </>
        )}
      </section>
    </div>
  )
}
