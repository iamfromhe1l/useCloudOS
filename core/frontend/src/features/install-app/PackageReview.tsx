import { type PackageMetadata, permissionMetadata } from '@usecloud/manifest'
import { Dialog } from '@usecloud/ui/overlays'

import { type InstalledApplication, TrustBadge } from '@/entities/application'

import { InstallDecisionSummary } from './InstallDecisionSummary'

export function PackageReview({
  selected,
  previous,
  local,
}: {
  selected: PackageMetadata
  previous?: InstalledApplication
  local: boolean
}) {
  const updating = Boolean(previous)
  return (
    <>
      <Dialog.Description className="text-body-medium">
        {updating
          ? 'Review the package and any new access before updating.'
          : 'Review this application’s trust and requested access before installing. Cancel leaves this review without installing or granting access.'}
      </Dialog.Description>
      {<TrustBadge trust={selected.trust} publisher={selected.signature?.publisherName} />}
      <p className="text-body-small">
        {updating ? (
          <>
            Installed version {previous?.manifest.metadata.version} · Target version{' '}
            {selected.manifest.metadata.version}.
          </>
        ) : (
          <>
            Version {selected.manifest.metadata.version} · {selected.manifest.runtime.type}.
          </>
        )}
        {selected.trust !== 'verified' &&
          ' This publisher is not trusted by your platform. Embedded/native code requires explicit development policy.'}
        {updating &&
          ' Review all changes before approving. Existing revoked permissions stay revoked; newly requested permissions require this approval.'}
      </p>
      {!updating && <InstallDecisionSummary selected={selected} local={local} />}
      {selected.signature && (
        <details className="text-body-small">
          <summary>Publisher and integrity details</summary>
          <p>{selected.signature.publisherId}</p>
          <p className="text-mono-small break-all">{selected.signature.keyId}</p>
        </details>
      )}
      {!updating && <h3 className="text-title-medium">Requested access</h3>}
      {!updating && selected.manifest.permissions.length === 0 && (
        <p className="text-body-small">No permissions requested by this package.</p>
      )}
      <ul className="divide-y divide-outline-variant">
        {selected.manifest.permissions.map((p) => (
          <li key={p} className="min-w-0 space-y-1 py-3 wrap-anywhere first:pt-0 last:pb-0">
            <p>
              {permissionMetadata[p].title}
              {previous && !previous.manifest.permissions.includes(p) && ' — NEW access'}{' '}
              <span className="text-body-small text-on-surface-variant">
                ({permissionMetadata[p].risk} risk)
              </span>
            </p>
            <details className="text-body-small">
              <summary>Technical identifier</summary>
              {p}
            </details>
          </li>
        ))}
      </ul>
    </>
  )
}
