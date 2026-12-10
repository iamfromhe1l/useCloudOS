import { SegmentedControl } from '@/shared/ui/selection'

import type { ContainerStateFilter } from './discovery'

const options = [
  { value: 'all', label: 'All' },
  { value: 'running', label: 'Running' },
  { value: 'stopped', label: 'Stopped' },
  { value: 'other', label: 'Other' },
] as const

export function ContainerFilters({
  value,
  onChange,
}: {
  value: ContainerStateFilter
  onChange: (value: ContainerStateFilter) => void
}) {
  return (
    <SegmentedControl
      label="Container state filter"
      value={value}
      options={options}
      onChange={onChange}
    />
  )
}
