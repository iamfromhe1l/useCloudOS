import { Icon, type IconName } from '@usecloud/ui'

export function PlanFact({
  icon,
  label,
  value,
  mono = false,
}: {
  icon: IconName
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div>
      <dt className="flex items-center gap-2">
        <Icon name={icon} className="size-5 shrink-0 text-on-surface-variant" />
        {label}
      </dt>
      <dd className={mono ? 'font-mono' : undefined}>{value}</dd>
    </div>
  )
}
