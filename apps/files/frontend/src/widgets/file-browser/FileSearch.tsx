import { Icon, PillButton } from '@usecloud/ui'
import { useRef } from 'react'

export function FileSearch({
  draft,
  activeQuery,
  onDraftChange,
  onSearch,
}: {
  draft: string
  activeQuery: string
  onDraftChange(value: string): void
  onSearch(query: string): void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const canClear = draft.length > 0 || activeQuery.length > 0
  function clear() {
    onDraftChange('')
    onSearch('')
    inputRef.current?.focus()
  }
  return (
    <form
      aria-label="Search this folder"
      className="flex min-w-36 basis-full items-center gap-2 sm:min-w-64 sm:flex-1 sm:basis-auto lg:w-80 lg:flex-none"
      onSubmit={(e) => {
        e.preventDefault()
        onSearch(draft.trim())
      }}
    >
      <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-shape-medium bg-surface-container-high px-3 focus-within:outline-2 focus-within:outline-primary">
        <Icon name="search" className="size-5 shrink-0 text-on-surface-variant" />
        <input
          ref={inputRef}
          type="text"
          name="q"
          enterKeyHint="search"
          aria-label="Search this folder"
          placeholder="Search this folder"
          maxLength={100}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          className="w-full min-w-0 bg-transparent text-body-medium outline-none"
        />
      </label>
      <PillButton type="submit" tone="quiet" className="shrink-0">
        Search
      </PillButton>
      {canClear && (
        <PillButton
          type="button"
          tone="quiet"
          aria-label="Clear search"
          className="shrink-0"
          onClick={clear}
        >
          Clear
        </PillButton>
      )}
    </form>
  )
}
