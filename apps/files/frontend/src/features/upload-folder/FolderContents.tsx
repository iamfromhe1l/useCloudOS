import { Icon, StatusChip } from '@usecloud/ui'

import { formatBytes } from '@/entities/file-entry'

import type { Plan } from './plan'
import { conflict, denied, unknown } from './transfer'

function StepResult({ result }: { result: string }) {
  if (result === 'Created' || result === 'Uploaded')
    return <StatusChip tone="success">{result}</StatusChip>
  if (result === unknown) return <StatusChip tone="warning">Unknown result</StatusChip>
  if (result === 'Not sent' || result === 'Waiting' || result === 'Sending')
    return <StatusChip>{result}</StatusChip>
  return (
    <StatusChip tone="error">
      {result === conflict ? 'Already exists' : result === denied ? 'Access denied' : result}
    </StatusChip>
  )
}

export function FolderContents({
  plan,
  states,
  finished,
  running,
}: {
  plan: Plan
  states: Map<string, string>
  finished: boolean
  running: boolean
}) {
  return (
    <>
      <p className="text-title-medium tabular-nums">
        {plan.count} files · {plan.steps.length - plan.count} folders · {formatBytes(plan.bytes)}
      </p>
      <ul
        aria-label="Folder contents"
        className="divide-y divide-outline-variant rounded-shape-medium bg-surface-container px-3"
      >
        {plan.steps.map((step) => (
          <li
            key={step.path}
            className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2"
          >
            <span className="flex min-w-0 flex-1 basis-32 items-start gap-2 text-body-small">
              <Icon
                name={step.file ? 'upload' : 'folder'}
                className="size-5 shrink-0 text-primary"
              />
              <span className="min-w-0 wrap-anywhere">
                <bdi className="whitespace-pre-wrap">{step.relative}</bdi>
                {step.file && (finished || running) && (
                  <span className="text-on-surface-variant"> · {formatBytes(step.file.size)}</span>
                )}
              </span>
            </span>
            {finished || running ? (
              <StepResult result={states.get(step.path) ?? (finished ? 'Not sent' : 'Waiting')} />
            ) : (
              <span className="text-label-medium text-on-surface-variant">
                {step.file ? formatBytes(step.file.size) : 'Folder'}
              </span>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
