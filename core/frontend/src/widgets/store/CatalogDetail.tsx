import { type PackageMetadata, permissionMetadata, type TrustLevel } from '@usecloud/manifest'

import { TrustBadge, useApplicationRegistry, useCatalog } from '@/entities/application'
import { formatBytes } from '@/shared/lib'
import { ErrorState, Icon, InfoRow, PillButton, SettingsSection } from '@/shared/ui'

import { CatalogCard } from './CatalogCard'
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
}: {
  candidate: PackageMetadata
  back: () => void
}) {
  const m = candidate.manifest
  const catalog = useCatalog()
  const registry = useApplicationRegistry()
  const catalogStale = catalog.isError
  const registryState = registry.isError
    ? registry.data
      ? 'stale'
      : 'unknown'
    : registry.data
      ? 'confirmed'
      : 'pending'
  const installed = registry.data?.applications.find(
    (app) => app.manifest.metadata.id === m.metadata.id,
  )
  const updating = installed && installed.manifest.metadata.version !== m.metadata.version
  const confirmed = registryState === 'confirmed' && !catalogStale
  const accessDescription = !confirmed
    ? 'This package information is not a confirmation of installed state or current grants. Review the requested access when the catalog and installed apps are confirmed.'
    : updating
      ? 'Review the package and any newly requested access before updating. Existing revoked permissions stay revoked.'
      : installed
        ? 'This is the access requested by the package, not your current grants. Manage current permissions in Settings.'
        : 'Review and grant requested access before installing.'
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
      <PillButton tone="quiet" onClick={back} icon={<Icon name="arrowBack" className="size-5" />}>
        All applications
      </PillButton>
      {catalogStale && (
        <ErrorState
          title="Could not refresh the catalog"
          message="Showing last known package information, including verification status and requested access."
          action={
            <PillButton disabled={catalog.isFetching} onClick={() => void catalog.refetch()}>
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
            <PillButton disabled={registry.isFetching} onClick={() => void registry.refetch()}>
              {registry.isFetching ? 'Retrying installed apps…' : 'Retry installed apps'}
            </PillButton>
          }
        />
      )}
      <CatalogCard
        candidate={candidate}
        featured
        detail
        catalogStale={catalogStale}
        registryStale={registryState === 'stale'}
        detailUnconfirmed={!confirmed}
      />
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
          <ul className="space-y-4">
            {m.permissions.map((id) => (
              <li key={id}>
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
      <UpdateHistory id={m.metadata.id} installed={Boolean(installed)} />
      <SettingsSection title="Technical details">
        <details>
          <summary className="cursor-pointer rounded-shape-small text-label-large">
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
  )
}
