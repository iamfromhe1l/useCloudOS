import type { ReactNode } from 'react'

import { Icon, type IconName } from './Icon'
import { cn } from './lib/cn'
const tones = {
  primary: 'bg-primary-container text-on-primary-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
} as const
interface Props {
  icon?: IconName
  label: string
  value: ReactNode
  detail?: ReactNode
  progress?: number
  variant?: 'compact'
  tone?: 'primary' | 'secondary' | 'tertiary'
}
export function MetricWidget({
  icon,
  label,
  value,
  detail,
  progress,
  tone = 'primary',
  variant,
}: Props) {
  const normalized =
    typeof progress === 'number' && Number.isFinite(progress)
      ? Math.min(100, Math.max(0, progress))
      : undefined
  const compact = variant === 'compact'
  return (
    <div
      className={cn(
        'min-w-0',
        compact
          ? 'uc-metric-compact rounded-shape-panel-inner p-3 text-on-surface'
          : cn('rounded-shape-panel p-4', tones[tone]),
      )}
    >
      <div
        className={cn(
          'flex items-center gap-1.5 text-label-medium font-semibold',
          compact && 'text-on-surface-variant',
        )}
      >
        {icon && <Icon name={icon} className="size-4" />}
        {label}
      </div>
      <p
        className={cn(
          'font-medium [overflow-wrap:anywhere] tabular-nums',
          compact ? 'mt-1 text-title-large' : 'mt-3 text-metric-medium',
        )}
      >
        {value}
      </p>
      {detail && <div className="mt-1 text-body-small [overflow-wrap:anywhere]">{detail}</div>}
      {normalized !== undefined && (
        <div
          className={cn(
            'uc-progress-track h-1 overflow-hidden rounded-full bg-current/15',
            compact ? 'mt-2' : 'mt-3',
          )}
          role="progressbar"
          aria-label={label}
          aria-valuenow={normalized}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span
            className={cn(
              'uc-progress-fill block h-full rounded-full',
              compact ? 'bg-primary' : 'bg-current',
            )}
            style={{ width: normalized + '%' }}
          />
        </div>
      )}
    </div>
  )
}
