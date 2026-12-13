import type { HTMLAttributes, ReactNode } from 'react'

import { cn } from './lib/cn'
export function TonalSurface({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-shape-panel bg-surface-container p-4 text-on-surface',
        className,
      )}
      {...props}
    />
  )
}
const expressiveTones = {
  primary: 'bg-primary-container text-on-primary-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
  neutral: 'bg-surface-container-high text-on-surface',
} as const

/** A focal surface, not a replacement for ordinary panels or table rows. */
export function ExpressiveSurface({
  shape = 'hero',
  tone = 'neutral',
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  shape?: 'hero' | 'callout'
  tone?: keyof typeof expressiveTones
}) {
  return (
    <div
      {...props}
      className={cn('uc-expressive-surface min-w-0 p-6', expressiveTones[tone], className)}
      data-shape={shape}
    />
  )
}

/** Adjacent native buttons or links; not a composite keyboard widget. */
export function ActionGroup({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="group"
      {...props}
      className={cn(
        'uc-action-group inline-flex max-w-full flex-wrap gap-1 rounded-shape-panel bg-surface-container-high p-[var(--shape-panel-gap)]',
        className,
      )}
    />
  )
}

export function InfoRow({
  label,
  value,
  mono = false,
}: {
  label: string
  value: ReactNode
  mono?: boolean
}) {
  return (
    <div className="grid grid-cols-1 gap-1 border-b border-outline-variant py-3 text-body-medium last:border-0 medium:grid-cols-[minmax(6rem,0.4fr)_minmax(0,1fr)] medium:gap-4">
      <dt className="text-on-surface-variant">{label}</dt>
      <dd className={cn('min-w-0 [overflow-wrap:anywhere]', mono && 'font-mono')}>{value}</dd>
    </div>
  )
}
export function SettingsSection({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section className="my-4">
      <header className="mb-2.5">
        <h3 className="text-title-medium font-semibold">{title}</h3>
        {description && (
          <p className="mt-1 text-body-small text-on-surface-variant">{description}</p>
        )}
      </header>
      <TonalSurface>{children}</TonalSurface>
    </section>
  )
}
