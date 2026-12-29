import { type RefObject, useId } from 'react'

import { Icon, IconButton } from '@/shared/ui'

import styles from './CatalogSearch.module.css'

export function CatalogSearch({
  value,
  onChange,
  inputRef,
}: {
  value: string
  onChange(value: string): void
  inputRef: RefObject<HTMLInputElement | null>
}) {
  const id = useId()
  function clear() {
    onChange('')
    inputRef.current?.focus()
  }
  return (
    <div className={styles.wrapper}>
      <label htmlFor={id} className={styles.visibleLabel}>
        Search applications
      </label>
      <div className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-shape-control bg-surface-container-high px-4 focus-within:ring-2 focus-within:ring-primary sm:max-w-md">
        <Icon name="search" className="size-5 shrink-0" />
        <input
          id={id}
          ref={inputRef}
          aria-label="Search applications"
          placeholder="Search applications"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-w-0 bg-transparent text-body-medium outline-none"
        />
        {value.length > 0 && (
          <IconButton
            type="button"
            label="Clear search"
            onClick={clear}
            icon={<Icon name="close" className="size-4" />}
          />
        )}
      </div>
    </div>
  )
}
