import { PillButton } from '@usecloud/ui'

type Read = { isSuccess: boolean; fetchStatus: string; isPlaceholderData: boolean }
export function canPinInbox(
  path: string,
  search: string,
  offset: number,
  root: Read,
  entries: Read,
) {
  return (
    !!path &&
    !search &&
    !offset &&
    [root, entries].every(
      (read) => read.isSuccess && read.fetchStatus === 'idle' && !read.isPlaceholderData,
    )
  )
}

export function SessionInbox({
  path,
  current,
  filtered,
  review,
  clear,
}: {
  path: string
  current: boolean
  filtered: boolean
  review: () => void
  clear: () => void
}) {
  return (
    <section
      aria-label="Session inbox"
      className="mb-3 flex flex-wrap items-center gap-2 rounded-shape-medium bg-surface-container-high p-3"
    >
      <div className="min-w-0 flex-auto">
        <p role="status" className="text-label-large wrap-anywhere">
          {current ? 'Reviewing inbox' : 'Session inbox'} · {path}
        </p>
        <p className="text-body-small text-on-surface-variant">
          Shared storage only. Clearing this shortcut leaves files in place.
        </p>
      </div>
      <PillButton tone="neutral" onClick={review}>
        {!current ? 'Review inbox' : filtered ? 'Show from start' : 'Refresh inbox'}
      </PillButton>
      <PillButton tone="quiet" onClick={clear}>
        Clear shortcut
      </PillButton>
    </section>
  )
}
