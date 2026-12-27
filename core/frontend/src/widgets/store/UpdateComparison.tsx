import { type PackageMetadata, permissionMetadata } from '@usecloud/manifest'
import { useId, useState } from 'react'

import type { InstalledApplication } from '@/entities/application'
import { PillButton } from '@/shared/ui'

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
                App grants are separate from what your account can use. This review changes nothing.
                Check the publisher before deciding.
              </p>
              {!comparable ? (
                <p>Permission lists are incomplete. Access changes are unknown.</p>
              ) : permissions.length === 0 ? (
                <p>Neither version requests access.</p>
              ) : (
                <ul className="divide-y divide-outline-variant">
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
                      <li key={id} className="py-2">
                        <p className="text-label-large">{permissionMetadata[id].title}</p>
                        <p>
                          {change} · {grant}
                        </p>
                        <p className="text-body-small text-on-surface-variant">
                          {id} · {permissionMetadata[id].risk} risk
                        </p>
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
