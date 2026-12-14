import type { PackageMetadata } from '@usecloud/manifest'

import { formatBytes } from '@/shared/lib'
import { InfoRow } from '@/shared/ui'

/** Only facts present in the selected package; no resource estimates or external lookups. */
export function InstallDecisionSummary({
  selected,
  local,
}: {
  selected: PackageMetadata
  local: boolean
}) {
  const { manifest, sizeBytes } = selected
  return (
    <section aria-label="Package and resources" className="min-w-0 space-y-2">
      <dl>
        <InfoRow label="Source" value={local ? 'Selected .usecloud file' : 'Store catalog'} />
        <InfoRow label="Declared author" value={manifest.metadata.author} />
        <InfoRow
          label="Package size"
          value={sizeBytes === undefined ? 'Not reported' : formatBytes(sizeBytes)}
        />
        {manifest.runtime.type === 'container' && (
          <InfoRow
            label="Container image"
            value={<span className="wrap-anywhere">{manifest.runtime.image}</span>}
          />
        )}
        {manifest.frontend?.type === 'external' && (
          <InfoRow
            label="External interface"
            value={<span className="wrap-anywhere">{manifest.frontend.url}</span>}
          />
        )}
      </dl>
      <p className="text-body-small text-on-surface-variant">
        The author is declared in package metadata; verification applies to the signing key.
        Installed disk space, memory and CPU requirements are not reported by this package format.
      </p>
    </section>
  )
}
