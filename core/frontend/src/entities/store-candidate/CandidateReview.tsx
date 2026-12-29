import { useQuery } from '@tanstack/react-query'
import { Dialog } from '@usecloud/ui/overlays'
import { useLayoutEffect, useRef, useState } from 'react'

import { request } from '@/shared/api'
import { PillButton } from '@/shared/ui'

type Candidate = { metadata: { release: string } }
type ReviewProps<T extends Candidate> = {
  name: string
  read: (signal: AbortSignal) => Promise<T | 'unknown' | 'denied'>
  Evidence: React.ComponentType<{ value: T; onDenied: () => void }>
}
export function CandidateReview<T extends Candidate>(props: ReviewProps<T>) {
  const session = useQuery<{ id: string; role: string }>({
    queryKey: ['session'],
    queryFn: ({ signal }) => request<{ id: string; role: string }>('/api/v1/session', { signal }),
    enabled: false,
  })
  const id = session.data?.id
  if (
    !session.isSuccess ||
    typeof id !== 'string' ||
    !id.trim() ||
    id === 'development' ||
    session.data.role !== 'admin'
  )
    return null
  return (
    <Check
      {...props}
      key={id}
      checking={session.fetchStatus !== 'idle'}
      epoch={session.dataUpdatedAt}
    />
  )
}

function Check<T extends Candidate>({
  name,
  read,
  Evidence,
  checking,
  epoch,
}: ReviewProps<T> & { checking: boolean; epoch: number }) {
  const [result, set] = useState<T | 'loading' | 'unknown' | 'denied' | null>(null)
  const job = useRef<AbortController | null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  function cancel() {
    job.current?.abort()
    job.current = null
  }
  useLayoutEffect(() => {
    set(null)
    return cancel
  }, [checking, epoch])
  function check() {
    if (checking || job.current) return
    const controller = new AbortController()
    job.current = controller
    set('loading')
    title.current?.focus()
    void read(controller.signal)
      .catch(() => 'unknown' as const)
      .then((next) => {
        if (controller.signal.aborted) return
        job.current = null
        set(next)
      })
  }
  return (
    <Dialog.Root
      open={!!result && !checking}
      onOpenChange={(open) => {
        if (open) check()
        else {
          cancel()
          set(null)
        }
      }}
    >
      <Dialog.Trigger asChild>
        <PillButton tone="primary" aria-disabled={checking}>
          Check evidence
        </PillButton>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim/60" />
        <Dialog.Content
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            title.current?.focus()
          }}
          className="fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[min(94vw,39rem)] -translate-x-1/2 -translate-y-1/2 space-y-3 overflow-auto rounded-shape-overlay border border-outline-variant bg-surface-container p-4 text-body-small wrap-anywhere text-on-surface sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Dialog.Title ref={title} tabIndex={-1} className="text-title-large font-semibold">
              {name}
              {result && typeof result === 'object' ? ' · ' + result.metadata.release : ''}
            </Dialog.Title>
            <Dialog.Close asChild>
              <PillButton tone="quiet">Close</PillButton>
            </Dialog.Close>
          </div>
          <Dialog.Description>Offline snapshot · Installation blocked</Dialog.Description>
          {result === 'loading' && <p role="status">Checking local evidence…</p>}
          {result === 'denied' && <p role="alert">Administrator access required.</p>}
          {result === 'unknown' && <p role="alert">Evidence unavailable. Nothing confirmed.</p>}
          {result && typeof result === 'object' && (
            <Evidence
              value={result}
              onDenied={() => {
                set('denied')
                title.current?.focus()
              }}
            />
          )}
          {result && result !== 'loading' && result !== 'denied' && (
            <PillButton tone="primary" onClick={check}>
              {result === 'unknown' ? 'Retry' : 'Check again'}
            </PillButton>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
