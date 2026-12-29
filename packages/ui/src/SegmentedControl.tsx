import * as ToggleGroup from '@radix-ui/react-toggle-group'
import type { ReactNode } from 'react'

import { Icon } from './Icon'
import { cn } from './lib/cn'
interface Segment<T extends string> {
  value: T
  label: string
  /** Noninteractive, decorative preview; the string label remains the accessible name. */
  visual?: ReactNode
}
interface Props<T extends string> {
  disabled?: boolean
  label: string
  value: T
  options: readonly Segment<T>[]
  onChange: (value: T) => void
  className?: string
}
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
  disabled,
}: Props<T>) {
  const visual = options.some((option) => option.visual != null)
  const change = (next: string) => {
    const option = options.find((item) => item.value === next)
    if (option) onChange(option.value)
  }
  return (
    <ToggleGroup.Root
      disabled={disabled}
      type="single"
      aria-label={label}
      value={value}
      onValueChange={change}
      className={cn(
        'inline-flex max-w-full flex-wrap gap-1 rounded-shape-panel bg-surface-container-high p-[var(--shape-panel-gap,0.5rem)]',
        visual && 'w-full gap-2 bg-transparent p-0',
        className,
      )}
    >
      {options.map((option) => (
        <ToggleGroup.Item
          key={option.value}
          value={option.value}
          className={cn(
            'uc-selectable group min-h-[var(--control-min-size,2.75rem)] max-w-full min-w-0 rounded-shape-panel-inner border border-transparent bg-transparent px-4 py-2 text-label-large font-semibold [overflow-wrap:anywhere] text-on-surface-variant data-[state=on]:rounded-shape-panel-inner data-[state=on]:bg-selection data-[state=on]:text-on-selection',
            visual &&
              'flex min-w-0 flex-[1_1_9rem] flex-col items-stretch gap-2 rounded-shape-panel border-outline-variant bg-surface-container p-[calc(var(--shape-panel-gap,0.5rem)-1px)] text-left data-[state=on]:rounded-shape-panel data-[state=on]:border-focus-ring',
          )}
        >
          {visual ? (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none block min-w-0 overflow-hidden rounded-shape-panel-inner"
              >
                {option.visual}
              </span>
              <span className="flex items-center justify-between gap-2">
                <span className="min-w-0">{option.label}</span>
                <Icon
                  name="checkCircle"
                  className="invisible size-5 group-data-[state=on]:visible"
                />
              </span>
            </>
          ) : (
            option.label
          )}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  )
}
