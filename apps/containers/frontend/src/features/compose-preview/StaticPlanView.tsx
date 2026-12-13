import { StatusChip } from '@/shared/ui'

import type { StaticPlan } from './staticPlan'

export function StaticPlanView({ plan }: { plan: StaticPlan }) {
  return (
    <section
      aria-label="Static import plan"
      className="min-w-0 space-y-3 rounded-shape-medium border border-outline-variant bg-surface-container p-4 [overflow-wrap:anywhere]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-title-medium font-semibold">Static import plan</h4>
        <StatusChip tone={plan.issues.length ? 'warning' : 'neutral'}>
          {plan.issues.length ? 'Incomplete plan' : 'Subset checks passed'}
        </StatusChip>
      </div>
      <p className="text-body-small text-on-surface-variant">
        Checked locally against a limited static subset. No host availability, image access,
        deployment compatibility or permission checks were performed. Nothing will be installed.
      </p>
      {plan.services.map((service) => (
        <div key={service.name} className="space-y-1 border-t border-outline-variant pt-2">
          <h5 className="font-medium">Service: {service.name}</h5>
          <p className="text-body-small">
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
          <ul className="list-disc space-y-1 pl-5 text-body-small">
            {plan.issues.map(({ field, reason }, index) => (
              <li key={index}>
                <span className="font-medium">{field}</span>: {reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
