import { useState } from 'react'

import { PillButton, StatusChip } from '@/shared/ui'

import {
  immichRequirements,
  type Location,
  locations,
  type Target,
  targets,
} from './releaseRequirements'

export function ImmichPreflight({ fromCompose }: { fromCompose: boolean }) {
  const [target, setTarget] = useState<Target>('Unknown')
  const [location, setLocation] = useState<Location>('Unspecified')
  const { platform, storage, issues } = immichRequirements(target, location)
  return (
    <section
      aria-label="Immich requirements"
      className="min-w-0 space-y-3 rounded-shape-panel border border-outline-variant bg-surface-container p-4 text-body-small [overflow-wrap:anywhere]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-medium font-semibold">Immich v3.4.2</h3>
        <StatusChip tone="warning">Installation blocked</StatusChip>
      </div>
      <p>
        {fromCompose
          ? 'Release Compose text matches. Its floating tags must be pinned before use.'
          : 'Pinned four-service plan matches.'}{' '}
        This release requires managed service groups. No server or image was inspected.
      </p>
      <fieldset className="space-y-2">
        <legend className="font-medium">Target server (manual comparison)</legend>
        <div className="flex flex-wrap gap-2">
          {targets.map((name) => (
            <PillButton
              key={name}
              type="button"
              tone={target === name ? 'primary' : 'neutral'}
              aria-pressed={target === name}
              onClick={() => setTarget(name)}
            >
              {name}
            </PillButton>
          ))}
        </div>
        <p role="status">{platform}</p>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="font-medium">Planned database location</legend>
        <div className="flex flex-wrap gap-2">
          {locations.map((name) => (
            <PillButton
              key={name}
              type="button"
              tone={location === name ? 'primary' : 'neutral'}
              aria-pressed={location === name}
              onClick={() => setLocation(name)}
            >
              {name}
            </PillButton>
          ))}
        </div>
        <p role="status">{storage}</p>
      </fieldset>
      <h4 className="font-medium">Unresolved requirements</h4>
      <dl className="space-y-2">
        {issues.map(({ field, reason }) => (
          <div key={field}>
            <dt className="font-medium">{field}</dt>
            <dd className="text-on-surface-variant">{reason}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
