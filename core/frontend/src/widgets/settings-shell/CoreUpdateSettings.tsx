import { useState } from 'react'

import { useCoreUpdatePlan } from '@/entities/system'
import { InfoRow, PillButton, SettingsSection, StatusChip } from '@/shared/ui'

import { DiagnosticSummary, publicVersion } from './DiagnosticSummary'

function OperatorPlan({
  reading,
  adminId,
  developerVisibility,
  sessionConfirmed,
}: {
  adminId: string
  reading?: string
  developerVisibility: boolean
  sessionConfirmed: boolean
}) {
  const query = useCoreUpdatePlan(adminId)
  const [checked, setChecked] = useState(false)
  const busy = query.fetchStatus !== 'idle'
  const plan = checked && sessionConfirmed && !busy && !query.isError ? query.data : undefined
  return (
    <div className="min-w-0 space-y-3">
      <p role="status" className="text-body-small [overflow-wrap:anywhere] text-on-surface-variant">
        {!sessionConfirmed
          ? 'Waiting for administrator identity confirmation. Update status is unconfirmed.'
          : !checked
            ? 'Update status has not been checked.'
            : query.fetchStatus === 'paused'
              ? 'Waiting for a connection. Update status is unconfirmed.'
              : busy
                ? 'Reading the Core update plan…'
                : plan
                  ? 'No trusted Core update channel is configured. An update target cannot be confirmed.'
                  : 'Could not confirm Core update status. Check again when Core is available.'}
      </p>
      {plan && (
        <>
          <StatusChip tone="warning">Channel not configured</StatusChip>
          <dl>
            <InfoRow label="Running version at check" value={plan.running.version} mono />
          </dl>
          <p className="text-body-small text-on-surface-variant">
            No installation or restart is available from this view.
          </p>
          {developerVisibility && (
            <div className="min-w-0 space-y-2 border-t border-outline-variant pt-3 [overflow-wrap:anywhere]">
              <h4 className="text-title-medium">Technical update plan</h4>
              <dl>
                <InfoRow
                  label="Running commit at check"
                  value={plan.running.commit ?? 'Not recorded'}
                  mono
                />
                <InfoRow label="Applicability" value="Unknown" />
                <InfoRow label="Compatibility" value="Unknown" />
                <InfoRow label="Pending restart" value="Unknown" />
              </dl>
              <p className="text-body-small">
                All steps are blocked. A successful installation would require a manual Core
                restart.
              </p>
              <details>
                <summary className="min-h-11 cursor-pointer content-center text-label-large text-primary">
                  Review blocked steps
                </summary>
                <ol className="list-decimal space-y-1 pl-5 text-body-small">
                  {plan.steps.map((step) => (
                    <li key={step.id}>{step.description}</li>
                  ))}
                </ol>
              </details>
            </div>
          )}
        </>
      )}
      <PillButton
        aria-disabled={busy || !sessionConfirmed || undefined}
        onClick={() => {
          if (busy || !sessionConfirmed) return
          setChecked(true)
          void query.refetch()
        }}
      >
        {busy
          ? 'Checking Core update status…'
          : checked && query.isError
            ? 'Retry Core update check'
            : 'Check Core update status'}
      </PillButton>
      {sessionConfirmed && developerVisibility && reading && (
        <DiagnosticSummary
          text={[
            reading,
            !checked
              ? 'Update plan: not checked'
              : query.fetchStatus === 'paused'
                ? 'Update plan: paused'
                : busy
                  ? 'Update plan: checking'
                  : plan
                    ? [
                        'Update channel: not configured',
                        'Version at check: ' + publicVersion(plan.running.version),
                        'Applicability, compatibility and pending restart: unknown',
                      ].join('\n')
                    : 'Update plan: read failed' + (query.data ? ' (cached values omitted)' : ''),
          ].join('\n')}
        />
      )}
    </div>
  )
}

export function CoreUpdateSettings({
  reading,
  adminId,
  developerVisibility,
  sessionConfirmed = true,
}: {
  adminId?: string
  reading?: string
  developerVisibility: boolean
  sessionConfirmed?: boolean
}) {
  return (
    <div role="region" aria-label="Core update status">
      <SettingsSection
        title="Core update status"
        description="Core is the server platform. Application updates are managed separately in Store."
      >
        {adminId ? (
          <OperatorPlan
            key={adminId}
            reading={reading}
            adminId={adminId}
            developerVisibility={developerVisibility}
            sessionConfirmed={sessionConfirmed}
          />
        ) : (
          <p className="text-body-small text-on-surface-variant">
            Only a signed-in administrator can check the Core update plan.
          </p>
        )}
      </SettingsSection>
    </div>
  )
}
