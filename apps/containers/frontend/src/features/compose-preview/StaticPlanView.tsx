import { Icon, StatusChip } from '@/shared/ui'

import { PortCheck } from './PortCheck'
import type { StaticPlan } from './staticPlan'

export function StaticPlanView({ plan }: { plan: StaticPlan }) {
  return (
    <section
      aria-label="Static import plan"
      className="min-w-0 space-y-3 rounded-shape-panel bg-surface-container p-4 [overflow-wrap:anywhere]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-title-medium font-semibold">Static import plan</h4>
        <StatusChip tone={plan.issues.length ? 'warning' : 'neutral'}>
          {plan.issues.length ? 'Incomplete plan' : 'Subset checks passed'}
        </StatusChip>
      </div>
      <p className="text-body-small text-on-surface-variant">
        Local subset only · Host, image access, compatibility and permissions unchecked. Nothing
        will be installed.
      </p>
      <PortCheck plan={plan} />
      {plan.dependencyOrder === null && (
        <p className="flex gap-2 text-body-small">
          <Icon name="info" className="size-5 shrink-0" />
          Dependency order unavailable. Review the excluded declarations below.
        </p>
      )}
      {plan.dependencyOrder && (
        <section aria-label="Service dependencies" className="space-y-2">
          <h5 className="flex items-center gap-2 text-title-medium">
            <Icon name="dns" className="size-5 shrink-0" />
            One possible dependency order
          </h5>
          <p className="text-body-small text-on-surface-variant">
            Short depends_on lists only · Independent services may reorder. Health and readiness
            unchecked.
          </p>
          <ol className="list-inside list-decimal space-y-1 text-body-small marker:font-semibold marker:text-primary">
            {plan.dependencyOrder.map(({ service, requires }) => (
              <li key={service} className="rounded-shape-row bg-surface-container-high px-3 py-2">
                <strong className="text-label-large">{service}</strong> —{' '}
                {requires.length
                  ? 'Depends on: ' + requires.join(', ')
                  : 'No declared dependencies'}
              </li>
            ))}
          </ol>
        </section>
      )}
      {plan.services.map((service) => (
        <div key={service.name} className="space-y-1 border-t border-outline-variant pt-2">
          <h5 className="flex items-center gap-2 text-label-large">
            <Icon name="deployedCode" className="size-5 shrink-0" />
            Service: {service.name}
          </h5>
          <p className="font-mono text-body-small text-on-surface-variant">
            {service.image ? 'Image reference: ' + service.image : 'Image: not included'}
          </p>
          <ul className="space-y-1 text-body-small">
            {service.ports.map((port) => (
              <li key={port.published + '/' + port.protocol}>
                Port: {port.published} → {port.target} ({port.protocol})
              </li>
            ))}
            {service.volumes.map((volume) => (
              <li key={volume.target}>
                Volume: {volume.source} → {volume.target} (
                {volume.readOnly ? 'read-only' : 'read/write'})
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="text-body-small">
        Named volumes in plan: {plan.namedVolumes.join(', ') || 'None'}
      </p>
      {plan.issues.length > 0 && (
        <div className="space-y-2">
          <h5 className="font-medium">Excluded declarations and reasons</h5>
          <ul className="divide-y divide-outline-variant text-body-small">
            {plan.issues.map(({ field, reason }, index) => (
              <li key={index} className="py-2">
                <span className="font-medium">{field}</span>: {reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
