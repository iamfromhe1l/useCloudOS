import { Icon, PillButton, SelectField, TextField } from '@usecloud/ui'
import { useRef, useState } from 'react'

import type { FamilyFilter } from '@/shared/api/family'

export function FolderDiscovery({
  filter,
  total,
  disabled,
  onApply,
}: {
  filter: FamilyFilter
  total?: number
  disabled: boolean
  onApply: (next: FamilyFilter) => void
}) {
  const [draft, setDraft] = useState(filter.q)
  const input = useRef<HTMLInputElement>(null)
  const q = draft.trim()
  const error =
    new TextEncoder().encode(draft).length > 400
      ? 'Use a shorter name (400 bytes maximum).'
      : /[\\/\p{Cc}]/u.test(draft)
        ? 'Enter a name without slashes or control characters.'
        : undefined
  return (
    <form
      role="search"
      aria-label="Folder search"
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (!disabled && !error) {
          setDraft(q)
          onApply({ ...filter, q })
        }
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-[2_1_14rem]">
          <TextField
            ref={input}
            label="Search this folder"
            autoComplete="off"
            spellCheck={false}
            value={draft}
            error={error}
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value)}
          />
        </div>
        <div className="min-w-0 flex-[1_1_10rem]">
          <SelectField
            label="Sort by"
            value={filter.sort}
            disabled={disabled}
            onChange={(e) => onApply({ ...filter, sort: e.target.value as FamilyFilter['sort'] })}
          >
            <option value="name">Name</option>
            <option value="modified">Newest first</option>
            <option value="size">Largest first</option>
            <option value="type">Type</option>
          </SelectField>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          <PillButton
            type="submit"
            disabled={disabled || !!error}
            icon={<Icon name="search" className="size-5" />}
          >
            Search
          </PillButton>
          {(draft || filter.q) && (
            <PillButton
              type="button"
              tone="quiet"
              disabled={disabled}
              onClick={() => {
                input.current?.focus()
                setDraft('')
                if (filter.q) onApply({ ...filter, q: '' })
              }}
            >
              Clear
            </PillButton>
          )}
        </div>
      </div>
      <p role="status" className="text-body-small wrap-anywhere text-on-surface-variant">
        {total !== undefined && (
          <>
            {total} {total === 1 ? 'item' : 'items'}
            {filter.q && (
              <>
                {' '}
                for “<bdi>{filter.q}</bdi>”
              </>
            )}{' '}
            · Folders first
          </>
        )}
      </p>
    </form>
  )
}
