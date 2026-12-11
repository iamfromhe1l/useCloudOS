import type { Ref } from 'react'

import { cn, Icon, PillButton } from '@/shared/ui'

export function ContainerSearch({
  value,
  onChange,
  inputRef,
  compact = false,
}: {
  value: string
  onChange: (value: string) => void
  inputRef?: Ref<HTMLInputElement>
  compact?: boolean
}) {
  return (
    <div
      className={cn(
        'flex min-h-11 min-w-0 items-center gap-2 rounded-shape-control bg-surface-container-high px-3 focus-within:outline-2 focus-within:outline-primary',
        compact
          ? 'w-full'
          : 'flex-1 basis-full sm:min-w-56 sm:flex-1 sm:basis-auto lg:w-72 lg:flex-none',
      )}
    >
      <Icon name="search" className="size-5 shrink-0 text-on-surface-variant" />
      <input
        ref={inputRef}
        type="text"
        enterKeyHint="search"
        aria-label="Search containers by name or image"
        placeholder="Search by name or image"
        maxLength={100}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full min-w-0 bg-transparent text-body-medium text-on-surface outline-none placeholder:text-on-surface-variant"
      />
      {value && (
        <PillButton
          tone="quiet"
          iconOnly
          aria-label="Clear search"
          className="size-9 min-h-9 shrink-0"
          onClick={() => onChange('')}
        >
          <Icon name="close" className="size-4" />
        </PillButton>
      )}
    </div>
  )
}
