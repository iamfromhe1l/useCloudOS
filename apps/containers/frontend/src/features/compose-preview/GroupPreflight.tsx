import { useState } from 'react'

import { PillButton, StatusChip } from '@/shared/ui'

import type { ComposePreview } from './parseCompose'
import {
  type Location,
  locations,
  releaseRequirements,
  type Target,
  targets,
} from './releaseRequirements'

export function GroupPreflight({
  profile,
  origin,
}: Pick<Extract<ComposePreview, { kind: 'group' }>, 'profile' | 'origin'>) {
  const { name, release, services } = profile.plan
  const [target, setTarget] = useState<Target>('Unknown')
  const [location, setLocation] = useState<Location>('Unspecified')
  const { platform, storage, issues } = releaseRequirements(profile, target, location)
  return (
    <section
      aria-label={name + ' requirements'}
      className="min-w-0 space-y-3 rounded-shape-panel border border-outline-variant bg-surface-container p-4 text-body-small [overflow-wrap:anywhere]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-medium font-semibold">
          {name} {release}
        </h3>
        <StatusChip tone="warning">Installation blocked</StatusChip>
      </div>
      <p>
        {origin === 'bundled'
          ? 'Built-in release profile. No file was compared.'
          : origin === 'compose'
            ? 'Release Compose text matches. Its floating tags must be pinned before use.'
            : 'Pinned release plan matches.'}{' '}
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
      <div className="space-y-2">
        <h4 className="font-medium">Volume ownership</h4>
        <p>
          Services in planned start order. Each data target requires a private app volume. No
          volumes are bound.
        </p>
        <ol className="list-decimal space-y-1 pl-5">
          {services.map((service) => (
            <li key={service.name}>
              <span className="font-medium">{service.name}</span> ·{' '}
              <code>{service.target || 'No volume'}</code>
            </li>
          ))}
        </ol>
        <p>
          Keep these volumes through stops and failed starts. Changes to ownership or location
          require a migration review.
        </p>
      </div>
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
