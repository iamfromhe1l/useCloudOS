import { type PackageMetadata, permissionMetadata, type TrustLevel } from '@usecloud/manifest'
import { useEffect, useRef } from 'react'

import { TrustBadge, useApplicationRegistry, useCatalog } from '@/entities/application'
import { formatBytes, useConfirmedRead } from '@/shared/lib'
import { ErrorState, Icon, InfoRow, PillButton, SettingsSection } from '@/shared/ui'

import { CatalogCard } from './CatalogCard'
import { UpdateComparison } from './UpdateComparison'
import { UpdateHistory } from './UpdateHistory'

const trustExplanation: Record<TrustLevel, string> = {
  verified: 'The package signature was verified against a publisher key trusted by your platform.',
  signed: 'The package signature is valid, but your platform does not trust this publisher key.',
  unsigned:
    'This package has no cryptographic publisher signature. Install or update only if you trust its source.',
}

const runtimeLabels = {
  native: 'Native application',
  container: 'Container application',
  external: 'External application',
} as const

export function CatalogDetail({
  candidate,
  back,
  backLabel = 'All applications',
}: {
  candidate: PackageMetadata
  back: () => void
  backLabel?: string
}) {
  const m = candidate.manifest
  const catalog = useCatalog()
  const registry = useApplicationRegistry()
  const registryReady = useConfirmedRead(registry)
  const catalogReady = useConfirmedRead(catalog)
  const offers = catalog.data?.applications.filter(
    (app) => app.manifest.metadata.id === m.metadata.id,
  )
  const matching = registry.data?.applications.filter(
    (app) => app.manifest.metadata.id === m.metadata.id,
  )
  const installedConfirmed = registryReady && matching?.length === 1
  const targetConfirmed =
    catalogReady &&
    offers?.length === 1 &&
    offers[0]?.digest === candidate.digest &&
    offers[0]?.manifest.metadata.version === m.metadata.version
  const catalogStale = catalog.isError
  const registryState = registry.isError
    ? registry.data
      ? 'stale'
      : 'unknown'
    : registry.data
      ? 'confirmed'
      : 'pending'
  const installed = matching?.[0]
  const updating = installed && installed.manifest.metadata.version !== m.metadata.version
  const confirmed = registryState === 'confirmed' && !catalogStale
  const accessDescription = !confirmed
    ? 'This package information is not a confirmation of installed state or current grants. Review the requested access when the catalog and installed apps are confirmed.'
    : updating
      ? 'Review the package and any newly requested access before updating. Existing revoked permissions stay revoked.'
      : installed
        ? 'This is the access requested by the package, not your current grants. Manage current permissions in Settings.'
        : 'Review and grant requested access before installing.'
  const backRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (backLabel !== 'All applications') backRef.current?.focus()
  }, [backLabel])
  const catalogRetryIntent = useRef<{ origin: Element | null } | null>(null)
  const registryRetryIntent = useRef<{ origin: Element | null } | null>(null)
  // A pending Retry stays focusable (aria-disabled + guard instead of native
  // disabled) so keyboard focus is not lost while the request is in flight or
  // after it fails; the guard prevents a second refetch from re-arming intent.
  const retryCatalog = () => {
    if (catalog.isFetching) return
    catalogRetryIntent.current = { origin: document.activeElement }
    void catalog.refetch().then((result) => {
      if (result.isError) catalogRetryIntent.current = null
    })
  }
  const retryRegistry = () => {
    if (registry.isFetching) return
    registryRetryIntent.current = { origin: document.activeElement }
    void registry.refetch().then((result) => {
      if (result.isError) registryRetryIntent.current = null
    })
  }
  useEffect(() => {
    const intent = catalogRetryIntent.current
    if (!intent || catalog.isError) return
    catalogRetryIntent.current = null
    const active = document.activeElement
    if (active && active !== document.body && active !== intent.origin) return
    backRef.current?.focus()
  }, [catalog.isError])
  useEffect(() => {
    const intent = registryRetryIntent.current
    if (!intent || registry.isError) return
    registryRetryIntent.current = null
    const active = document.activeElement
    if (active && active !== document.body && active !== intent.origin) return
    backRef.current?.focus()
  }, [registry.isError])
  return (
    <div className="@container/catalog mx-auto flex max-w-5xl flex-col gap-4">
      <PillButton
        ref={backRef}
        tone="quiet"
        onClick={back}
        icon={<Icon name="arrowBack" className="size-5" />}
      >
        {backLabel}
      </PillButton>
      {catalogStale && (
        <ErrorState
          title="Could not refresh the catalog"
          message="Showing last known package information, including verification status and requested access."
          action={
            <PillButton aria-disabled={catalog.isFetching || undefined} onClick={retryCatalog}>
              {catalog.isFetching ? 'Retrying catalog…' : 'Retry catalog'}
            </PillButton>
          }
        />
      )}
      {registryState === 'pending' && (
        <p role="status" className="text-body-medium text-on-surface-variant">
          Checking installed apps. Installation and update status are not yet confirmed.
        </p>
      )}
      {(registryState === 'unknown' || registryState === 'stale') && (
        <ErrorState
          title={
            registryState === 'stale'
              ? 'Could not refresh installed apps'
              : 'Installed apps unavailable'
          }
          message={
            registryState === 'stale'
              ? 'Showing last known installed information. Current installation and update status are not confirmed.'
              : 'Installation and update status are unknown.'
          }
          action={
            <PillButton aria-disabled={registry.isFetching || undefined} onClick={retryRegistry}>
              {registry.isFetching ? 'Retrying installed apps…' : 'Retry installed apps'}
            </PillButton>
          }
        />
      )}
      {/* The requested-access explanation precedes the application card in the
          DOM so assistive reading order matches the compact visual order for
          every user; sm:order-* restores the established desktop layout. */}
      <div className="sm:order-3">
        <SettingsSection
          title={catalogStale ? 'Last known requested access' : 'Requested access'}
          description={accessDescription}
        >
          {m.permissions.length === 0 ? (
            <p className="text-body-medium">
              {catalogStale
                ? 'No permissions requested in the last known package information.'
                : 'No permissions requested by this package.'}
            </p>
          ) : (
            <ul className="divide-y divide-outline-variant">
              {m.permissions.map((id) => (
                <li key={id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-label-large">{permissionMetadata[id].title}</p>
                  {permissionMetadata[id].description !== permissionMetadata[id].title && (
                    <p className="mt-1 text-body-small text-on-surface-variant">
                      {permissionMetadata[id].description}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SettingsSection>
      </div>
      <div className="sm:order-1">
        <CatalogCard
          candidate={candidate}
          featured
          detail
          catalogStale={catalogStale}
          registryStale={registryState === 'stale'}
          detailUnconfirmed={!confirmed}
        />
      </div>
      <div className="space-y-3 sm:order-2">
        <p className="text-body-small text-on-surface-variant">
          Application data is retained independently of the installed package.
        </p>
        <SettingsSection title="Publisher and package trust">
          <dl>
            <InfoRow label="Declared author" value={m.metadata.author} />
            <InfoRow
              label="Signing publisher"
              value={candidate.signature?.publisherName ?? 'Not provided in package metadata'}
            />
            <InfoRow
              label={catalogStale ? 'Last known verification status' : 'Verification status'}
              value={<TrustBadge trust={candidate.trust} />}
            />
          </dl>
          <p className="mt-3 text-body-small [overflow-wrap:anywhere] text-on-surface-variant">
            {catalogStale ? 'Last known result: ' : ''}
            {trustExplanation[candidate.trust]} The author is declared in the application metadata;
            verification is about the signing key, not a grant of access.
          </p>
        </SettingsSection>
      </div>
      <div className="space-y-3 sm:order-4">
        {updating && (
          <UpdateComparison
            key={JSON.stringify([
              m.metadata.id,
              installed.digest,
              installed.updateSnapshot,
              candidate.digest,
            ])}
            installed={installed}
            candidate={candidate}
            confirmed={installedConfirmed && targetConfirmed}
          />
        )}
        <UpdateHistory id={m.metadata.id} installed={installedConfirmed} />
        <SettingsSection title="Technical details">
          <details>
            <summary className="cursor-pointer rounded-shape-row text-label-large">
              Version, runtime and package size
            </summary>
            <dl className="mt-3">
              <InfoRow label="Version" value={m.metadata.version} />
              <InfoRow label="Runtime" value={runtimeLabels[m.runtime.type]} />
              {candidate.sizeBytes && (
                <InfoRow label="Package size" value={formatBytes(candidate.sizeBytes)} />
              )}
            </dl>
          </details>
        </SettingsSection>
      </div>
    </div>
  )
}
