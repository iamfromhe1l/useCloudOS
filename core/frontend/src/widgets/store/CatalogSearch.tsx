import { type RefObject, useId } from 'react'

import { Icon } from '@/shared/ui'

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
      <div className="flex min-h-11 min-w-0 items-center gap-2 rounded-full bg-surface-container-high px-4 focus-within:ring-2 focus-within:ring-primary">
        <Icon name="search" className="size-5 shrink-0" />
        <input
          id={id}
          ref={inputRef}
          aria-label="Search applications"
          placeholder="Search applications"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-44 min-w-0 bg-transparent text-body-medium outline-none"
        />
        {value.length > 0 && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={clear}
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-highest hover:text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
          >
            <Icon name="close" className="size-4" />
          </button>
        )}
      </div>
    </div>
  )
}
