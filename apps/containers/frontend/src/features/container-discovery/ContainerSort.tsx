import { SegmentedControl } from '@/shared/ui/selection'

import type { ContainerSortMode } from './discovery'

const options = [
  { value: 'default', label: 'Default' },
  { value: 'name', label: 'Name' },
  { value: 'status', label: 'Status' },
] as const

export function ContainerSort({
  value,
  onChange,
}: {
  value: ContainerSortMode
  onChange: (value: ContainerSortMode) => void
}) {
  return (
    <SegmentedControl
      label="Container sort order"
      value={value}
      options={options}
      onChange={onChange}
    />
  )
}
