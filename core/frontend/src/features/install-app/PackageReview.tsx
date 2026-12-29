import { type PackageMetadata, permissionMetadata } from '@usecloud/manifest'
import { Dialog } from '@usecloud/ui/overlays'

import { type InstalledApplication, TrustBadge } from '@/entities/application'
import { ExpressiveSurface, StatusChip } from '@/shared/ui'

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
  const permissions = selected.manifest.permissions
  const added = previous
    ? permissions.filter((id) => !previous.manifest.permissions.includes(id))
    : []
  const retained = previous
    ? permissions.filter((id) => previous.manifest.permissions.includes(id))
    : permissions
  return (
    <>
      <Dialog.Description className="text-body-small text-on-surface-variant">
        {updating
          ? 'Review the package and any new access before updating.'
          : 'Review trust and access. Cancel leaves this review without installing or granting access.'}
      </Dialog.Description>
      <ExpressiveSurface
        shape="callout"
        tone={selected.trust === 'verified' ? 'secondary' : 'neutral'}
        className="space-y-1 px-3 py-2"
      >
        <TrustBadge trust={selected.trust} publisher={selected.signature?.publisherName} />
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
        </p>
        <p className="text-body-small">
          {updating && (local ? 'Selected .usecloud file · ' : 'Store catalog · ')}Package digest{' '}
          <bdi className="font-mono wrap-anywhere">{selected.digest || 'Not reported'}</bdi>
        </p>
      </ExpressiveSurface>
      {(updating || selected.trust !== 'verified') && (
        <p
          className={
            selected.trust === 'verified'
              ? 'border-s-4 border-primary px-3 text-body-small'
              : 'rounded-shape-row bg-warning-container px-3 py-2 text-body-small text-on-warning-container'
          }
        >
          {selected.trust !== 'verified' &&
            ' This publisher is not trusted by your platform. Embedded/native code requires explicit development policy.'}
          {updating &&
            ' Review all changes before approving. Existing revoked permissions stay revoked; newly requested permissions require this approval.'}
        </p>
      )}
      {!updating && <InstallDecisionSummary selected={selected} local={local} />}
      {selected.signature && (
        <details className="text-body-small">
          <summary>Publisher and integrity details</summary>
          <p>{selected.signature.publisherId}</p>
          <p className="text-mono-small break-all">{selected.signature.keyId}</p>
        </details>
      )}

      {!updating && selected.manifest.permissions.length === 0 && (
        <p className="text-body-small">No permissions requested by this package.</p>
      )}
      {[added, retained].map(
        (group, i) =>
          group.length > 0 && (
            <section key={i} className="space-y-2">
              <h3 className="text-title-medium font-semibold">
                {i === 0 ? 'New requests' : updating ? 'Still requested' : 'Requested access'}
              </h3>
              <ul className="grid gap-1">
                {group.map((p) => (
                  <li
                    key={p}
                    className="min-w-0 space-y-1 rounded-shape-row bg-surface-container-high px-3 py-2 text-body-medium wrap-anywhere"
                  >
                    <p>
                      {permissionMetadata[p].title}{' '}
                      {i === 0 && <StatusChip tone="warning">NEW access</StatusChip>}{' '}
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
            </section>
          ),
      )}
    </>
  )
}
