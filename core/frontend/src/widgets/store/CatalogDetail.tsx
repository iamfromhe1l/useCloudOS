import { type PackageMetadata, permissionMetadata, type TrustLevel } from '@usecloud/manifest'

import { TrustBadge, useApplication } from '@/entities/application'
import { formatBytes } from '@/shared/lib'
import { Icon, InfoRow, PillButton, SettingsSection } from '@/shared/ui'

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
  const installed = useApplication(m.metadata.id)?.installed
  const updating = installed && installed.manifest.metadata.version !== m.metadata.version
  const accessDescription = updating
    ? 'Review the package and any newly requested access before updating. Existing revoked permissions stay revoked.'
    : installed
      ? 'This is the access requested by the package, not your current grants. Manage current permissions in Settings.'
      : 'Review and grant requested access before installing.'
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
      <PillButton tone="quiet" onClick={back} icon={<Icon name="arrowBack" className="size-5" />}>
        All applications
      </PillButton>
      <CatalogCard candidate={candidate} featured detail />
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
          <InfoRow label="Verification status" value={<TrustBadge trust={candidate.trust} />} />
        </dl>
        <p className="mt-3 text-body-small [overflow-wrap:anywhere] text-on-surface-variant">
          {trustExplanation[candidate.trust]} The author is declared in the application metadata;
          verification is about the signing key, not a grant of access.
        </p>
      </SettingsSection>
      <SettingsSection title="Requested access" description={accessDescription}>
        {m.permissions.length === 0 ? (
          <p className="text-body-medium">No permissions requested by this package.</p>
        ) : (
          <ul className="space-y-4">
            {m.permissions.map((id) => (
              <li key={id}>
                <p className="text-label-large">{permissionMetadata[id].title}</p>
                <p className="mt-1 text-body-small text-on-surface-variant">
                  {permissionMetadata[id].description}
                </p>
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
