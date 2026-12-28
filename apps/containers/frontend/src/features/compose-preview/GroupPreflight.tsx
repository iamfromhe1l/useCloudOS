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
  const { platform, storage, issues, architectureConflict, storageConflict } = releaseRequirements(
    profile,
    target,
    location,
  )
  return (
    <section
      aria-label={name + ' requirements'}
      className="min-w-0 space-y-3 rounded-shape-panel border border-outline-variant bg-surface-container p-4 text-body-small [overflow-wrap:anywhere] max-[320px]:px-1"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-medium font-semibold">
          {name} {release}
        </h3>
        <StatusChip tone="warning">Installation blocked</StatusChip>
      </div>
      <div className="grid gap-1">
        <strong>
          {origin === 'bundled'
            ? 'Built-in release profile. No file was compared.'
            : origin === 'compose'
              ? 'Release Compose text matches. Its floating tags must be pinned before use.'
              : 'Pinned release plan matches.'}
        </strong>
        <span className="text-on-surface-variant">
          Managed group required · No server or image inspected
        </span>
      </div>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-label-large">Target server · Manual comparison</legend>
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
        <div
          role="status"
          className="grid justify-items-start gap-1 rounded-shape-medium bg-surface-container-high p-2"
        >
          <StatusChip tone={architectureConflict ? 'error' : 'neutral'}>
            {architectureConflict
              ? 'Conflict'
              : target === 'Unknown'
                ? 'Select a target'
                : 'Hardware unverified'}
          </StatusChip>
          <span>{platform}</span>
        </div>
      </fieldset>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-label-large">Planned database location</legend>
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
        <div
          role="status"
          className="grid justify-items-start gap-1 rounded-shape-medium bg-surface-container-high p-2"
        >
          <StatusChip tone={storageConflict ? 'error' : 'neutral'}>
            {storageConflict
              ? 'Conflict'
              : location === 'Unspecified'
                ? 'Select storage'
                : 'Volume unverified'}
          </StatusChip>
          <span>{storage}</span>
        </div>
      </fieldset>
      <div className="space-y-2">
        <h4 className="text-title-medium">Volume ownership</h4>
        <p>Start order · Private app volumes required · None bound</p>
        <ol className="grid gap-1">
          {services.map((service, index) => (
            <li
              key={service.name}
              className="flex flex-wrap items-center gap-x-3 rounded-shape-medium bg-surface-container-high p-2"
            >
              <span
                aria-hidden="true"
                className="grid size-7 place-items-center rounded-full bg-secondary-container text-label-medium text-on-secondary-container"
              >
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 basis-36 text-label-large">{service.name}</span>
              <code className="min-w-0 text-on-surface-variant">
                {service.target || 'No volume'}
              </code>
            </li>
          ))}
        </ol>
        <p>
          Retain volumes after stops and failed starts. Review migration before moving or changing
          ownership.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-title-medium max-[320px]:text-label-large">Unresolved requirements</h4>
        <StatusChip tone="warning">{issues.length} unresolved</StatusChip>
      </div>
      <dl className="grid gap-1">
        {issues.map(({ field, reason }) => (
          <div
            key={field}
            className="grid gap-1 rounded-shape-medium bg-surface-container-high p-3 max-[320px]:px-1"
          >
            <dt className="text-label-large text-primary">{field}</dt>
            <dd className="text-on-surface-variant">{reason}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
