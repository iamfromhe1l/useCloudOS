import { useQuery } from '@tanstack/react-query'
import { Dialog } from '@usecloud/ui/overlays'
import { useLayoutEffect, useRef, useState } from 'react'

import { request } from '@/shared/api'
import { PillButton, StatusChip } from '@/shared/ui'

import { ProjectBuild } from './ProjectBuild'
import { readSnapshot, type Snapshot } from './snapshot'

export default function JellyfinReview() {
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
  return <Check key={id} checking={session.fetchStatus !== 'idle'} epoch={session.dataUpdatedAt} />
}

function Check({ checking, epoch }: { checking: boolean; epoch: number }) {
  const [result, set] = useState<Snapshot | 'loading' | 'unknown' | 'denied' | null>(null)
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
    void readSnapshot(controller.signal)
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
              Jellyfin{result && typeof result === 'object' ? ' · ' + result.metadata.release : ''}
            </Dialog.Title>
            <Dialog.Close asChild>
              <PillButton tone="quiet">Close</PillButton>
            </Dialog.Close>
          </div>
          <Dialog.Description>Offline snapshot · Installation blocked</Dialog.Description>
          {result === 'loading' && <p role="status">Checking local evidence…</p>}
          {result === 'denied' && <p role="alert">Administrator access required.</p>}
          {result === 'unknown' && <p role="alert">Evidence unavailable. Nothing confirmed.</p>}
          {result && typeof result === 'object' && <Evidence value={result} />}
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

function Evidence({ value }: { value: Snapshot }) {
  const m = value.metadata
  return (
    <>
      <div role="status" className="space-y-2 rounded-shape-panel bg-surface-container-high p-3">
        <h3 className="text-title-medium font-semibold">Official image</h3>
        <div className="flex flex-wrap gap-2">
          <StatusChip tone="info">Metadata match only</StatusChip>
          <StatusChip tone="warning">Origin unproven</StatusChip>
        </div>
        <p>No Store package, signature evidence or approval.</p>
        <p className="text-on-surface-variant">
          Snapshot committed 28 Dec 2026 UTC. Capture time and current registry state unknown.
        </p>
      </div>
      <ProjectBuild build={value.projectBuild} />
      <h3 className="text-title-medium font-semibold">Proposed setup</h3>
      <dl
        aria-label="Proposed setup"
        className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(9rem,45%)),1fr))] gap-2"
      >
        {[
          ['Media library', 'Read-only'],
          ['Configuration', 'Retained'],
          ['Cache', 'Separate'],
          ['LAN access', 'Off by default'],
        ].map(([label, text]) => (
          <div key={label} className="rounded-shape-row bg-surface-container-high p-3">
            <dt className="text-on-surface-variant">{label}</dt>
            <dd className="font-semibold">{text}</dd>
          </div>
        ))}
      </dl>
      <p>Placement, runtime, backup and network unknown. Playback untested.</p>
      <details>
        <summary className="cursor-pointer font-semibold">Technical details</summary>
        <dl className="mt-2 space-y-2">
          {[
            ['Snapshot commit', value.snapshotRevision],
            ['Committed', value.committedAt],
            ['Upstream release', m.release],
            ['Published', m.publishedAt],
            ['Source', m.source],
            ['Server commit', m.revision],
            ['Image', m.repository + ':' + m.tag],
            ['Platform', m.platform],
            ['Index', m.indexDigest],
            ['Manifest', m.manifestDigest],
            ['Source lock', m.lockDigest],
            ['Release record', m.recordDigest],
            ...Object.entries(value.proposed),
          ].map(([label, text]) => (
            <div key={label}>
              <dt className="text-on-surface-variant">{label}</dt>
              <dd>
                <code>{text}</code>
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  )
}
