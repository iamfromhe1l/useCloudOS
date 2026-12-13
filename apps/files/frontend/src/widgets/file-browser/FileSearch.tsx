import { Icon, PillButton } from '@usecloud/ui'
import type { RefObject } from 'react'

export function FileSearch({
  draft,
  activeQuery,
  onDraftChange,
  onSearch,
  onClear,
  inputRef,
}: {
  draft: string
  activeQuery: string
  onDraftChange(value: string): void
  onSearch(query: string): void
  onClear(): void
  inputRef: RefObject<HTMLInputElement | null>
}) {
  const canClear = draft.length > 0 || activeQuery.length > 0
  return (
    <form
      aria-label="Search this folder"
      className="files-search flex min-w-0 basis-full flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        onSearch(draft.trim())
      }}
    >
      <label className="flex min-h-11 min-w-24 flex-1 items-center gap-2 rounded-shape-control bg-surface-container-high px-3 focus-within:outline-2 focus-within:outline-primary">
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
      <PillButton type="submit" tone="neutral" className="shrink-0">
        Search
      </PillButton>
      {canClear && (
        <PillButton
          type="button"
          tone="quiet"
          aria-label="Clear search"
          className="shrink-0"
          onClick={onClear}
        >
          Clear
        </PillButton>
      )}
    </form>
  )
}
