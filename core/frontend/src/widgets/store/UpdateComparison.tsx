import { type PackageMetadata, permissionMetadata } from '@usecloud/manifest'
import { useId, useState } from 'react'

import type { InstalledApplication } from '@/entities/application'
import { PillButton, StatusChip } from '@/shared/ui'

type Permission = InstalledApplication['manifest']['permissions'][number]

function validList(value: unknown): value is Permission[] {
  return (
    Array.isArray(value) &&
    value.every((id) => typeof id === 'string' && Object.hasOwn(permissionMetadata, id)) &&
    new Set(value).size === value.length
  )
}

export function UpdateComparison({
  installed,
  candidate,
  confirmed,
}: {
  installed: InstalledApplication
  candidate: PackageMetadata
  confirmed: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const panel = useId()
  const previous = installed.manifest.permissions
  const requested = candidate.manifest.permissions
  const comparable = validList(previous) && validList(requested)
  const grants =
    validList(installed.grants) && comparable && installed.grants.every((p) => previous.includes(p))
      ? installed.grants
      : undefined
  const permissions = comparable ? [...new Set([...requested, ...previous])] : []
  return (
    <div className="space-y-3">
      <PillButton
        aria-expanded={expanded}
        aria-controls={panel}
        onClick={() => setExpanded(!expanded)}
      >
        Compare update access
      </PillButton>
      <div id={panel} hidden={!expanded}>
        {expanded &&
          (!confirmed ? (
            <p role="status">
              Comparison unavailable until the catalog and installed app are confirmed.
            </p>
          ) : (
            <section
              aria-label="Update comparison"
              className="space-y-2 text-body-medium wrap-anywhere"
            >
              <h3 className="text-title-medium">
                Installed {installed.manifest.metadata.version} → Target{' '}
                {candidate.manifest.metadata.version}
              </h3>
              <p className="text-body-small text-on-surface-variant">
                Read only · App grants differ from account access. Verify the publisher.
              </p>
              {!comparable ? (
                <p>Permission lists are incomplete. Access changes are unknown.</p>
              ) : permissions.length === 0 ? (
                <p>Neither version requests access.</p>
              ) : (
                <ul className="grid gap-1">
                  {permissions.map((id) => {
                    const before = previous.includes(id)
                    const after = requested.includes(id)
                    const change = !before
                      ? 'New request'
                      : !after
                        ? 'No longer requested'
                        : 'Still requested'
                    const grant = !grants
                      ? 'Grant unknown'
                      : grants.includes(id)
                        ? 'Granted'
                        : 'Not granted'
                    return (
                      <li
                        key={id}
                        className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-container-high p-3"
                      >
                        <div className="min-w-0 flex-1 basis-44">
                          <p className="text-label-large">{permissionMetadata[id].title}</p>
                          <code className="text-body-small text-on-surface-variant">{id}</code>
                        </div>
                        <dl className="flex flex-wrap gap-3">
                          <div>
                            <dt className="text-label-small text-on-surface-variant">Target</dt>
                            <dd>
                              <StatusChip tone={!before ? 'warning' : 'neutral'}>
                                {change}
                              </StatusChip>
                            </dd>
                          </div>
                          <div>
                            <dt className="text-label-small text-on-surface-variant">
                              Current grant
                            </dt>
                            <dd>
                              <StatusChip tone={grants ? 'neutral' : 'warning'}>{grant}</StatusChip>
                            </dd>
                          </div>
                          <div>
                            <dt className="text-label-small text-on-surface-variant">Risk</dt>
                            <dd>
                              <StatusChip
                                tone={permissionMetadata[id].risk === 'high' ? 'error' : 'neutral'}
                              >
                                {permissionMetadata[id].risk} risk
                              </StatusChip>
                            </dd>
                          </div>
                        </dl>
                      </li>
                    )
                  })}
                </ul>
              )}
              {!grants && (
                <p>
                  Current grants could not be confirmed. Check application permissions in Settings.
                </p>
              )}
            </section>
          ))}
      </div>
    </div>
  )
}
