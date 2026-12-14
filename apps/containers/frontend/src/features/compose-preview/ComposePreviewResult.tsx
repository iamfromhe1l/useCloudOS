import { ErrorState, Icon, StatusChip } from '@/shared/ui'

import { GroupPreflight } from './GroupPreflight'
import type { ComposePreview, PreviewValues } from './parseCompose'
import { StaticPlanView } from './StaticPlanView'

function Values({ field, empty = 'None declared' }: { field: PreviewValues; empty?: string }) {
  return (
    <div className="space-y-1">
      {field.values.length ? (
        <ul className="space-y-1 text-body-small [overflow-wrap:anywhere]">
          {field.values.map((value, index) => (
            <li className="font-mono whitespace-pre-wrap" key={index}>
              {value}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-small text-on-surface-variant">
          {field.incomplete ? 'Not previewed' : empty}
        </p>
      )}
      {field.incomplete && field.values.length > 0 && (
        <p className="text-body-small text-on-surface-variant">Some details not previewed</p>
      )}
    </div>
  )
}

export function ComposePreviewResult({ result }: { result: ComposePreview }) {
  if (result.kind === 'group')
    return (
      <>
        <GroupPreflight
          key={result.profile.plan.candidate}
          profile={result.profile}
          origin={result.origin}
        />
        {result.declared && <ComposePreviewResult result={result.declared} />}
      </>
    )
  if (result.kind === 'empty')
    return (
      <div className="flex min-h-16 min-w-0 items-start gap-3 rounded-shape-panel border border-dashed border-outline-variant bg-surface-container-low p-3 sm:p-4">
        <Icon name="info" className="mt-0.5 size-5 shrink-0 text-on-surface-variant" />
        <div>
          <h3 className="text-title-medium font-semibold">No preview yet</h3>
          <p className="text-body-small text-on-surface-variant">
            Paste YAML or choose a local file, then select Preview.
          </p>
        </div>
      </div>
    )
  if (result.kind === 'error')
    return <ErrorState title="Cannot preview Compose" message={result.message} />
  return (
    <div className="min-w-0 space-y-3">
      <StaticPlanView plan={result.plan} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-medium font-semibold">Declared services</h3>
        <StatusChip tone="neutral">
          {result.services.length} {result.services.length === 1 ? 'service' : 'services'}
        </StatusChip>
      </div>
      {result.warnings.length > 0 && (
        <section
          className="space-y-2 rounded-shape-panel border border-outline-variant bg-surface-container-high p-4 [overflow-wrap:anywhere]"
          aria-label="Preview warnings"
        >
          <h4 className="font-semibold">Some declarations were not previewed</h4>
          <p className="text-body-small text-on-surface-variant">
            Unsupported fields and their values are ignored. This is not a Compose validation
            result.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-body-small">
            {result.warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        </section>
      )}
      {result.services.map((service) => (
        <section
          key={service.name}
          className="min-w-0 space-y-3 rounded-shape-panel border border-outline-variant bg-surface-container p-4 [overflow-wrap:anywhere]"
        >
          <h4 className="text-title-medium font-semibold">{service.name}</h4>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 sm:col-span-2">
              <dt className="text-label-medium text-on-surface-variant">Image</dt>
              <dd>
                <Values field={service.image} empty="Not declared" />
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="mb-1 text-label-medium text-on-surface-variant">Ports</dt>
              <dd>
                <Values field={service.ports} />
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="mb-1 text-label-medium text-on-surface-variant">Volumes</dt>
              <dd>
                <Values field={service.volumes} />
              </dd>
            </div>
          </dl>
        </section>
      ))}
      <section className="space-y-1 rounded-shape-panel border border-outline-variant bg-surface-container p-4">
        <h4 className="text-title-medium font-semibold">Declared named volumes</h4>
        <Values field={result.volumes} />
      </section>
    </div>
  )
}
