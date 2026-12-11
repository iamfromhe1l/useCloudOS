import { PillButton } from '@usecloud/ui'
export function FolderPagination({
  offset,
  total,
  busy,
  onChange,
}: {
  offset: number
  total: number
  busy: boolean
  onChange: (offset: number) => void
}) {
  if (offset === 0 && total <= 100) return null
  return (
    <div className="flex gap-2">
      <PillButton
        tone="quiet"
        disabled={offset === 0 || busy}
        onClick={() => onChange(Math.max(0, offset - 100))}
      >
        Previous
      </PillButton>
      <PillButton
        tone="quiet"
        disabled={offset + 100 >= total || busy}
        onClick={() => onChange(offset + 100)}
      >
        Next
      </PillButton>
    </div>
  )
}
