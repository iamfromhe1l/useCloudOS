import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { PillButton, TonalSurface } from '@usecloud/ui'
import { SegmentedControl } from '@usecloud/ui/selection'
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import type { FamilyFolderList } from '@/shared/api/family'

import { MemberAccess, type ReviewTarget } from './MemberAccess'
import { readOutgoing } from './read-outgoing'
import type { FamilyFolderSummary } from './types'

export function SharedByMe({
  folders,
  refreshing,
  onRefresh,
  folderId,
  selected,
  busy,
  onReview,
  onBack,
  children,
}: {
  refreshing: boolean
  onRefresh: () => void
  folders: UseQueryResult<FamilyFolderList>
  folderId?: string
  selected?: FamilyFolderSummary
  busy: boolean
  onReview: (id: string) => void
  onBack: () => void
  children: ReactNode
}) {
  const title = useRef<HTMLHeadingElement>(null)
  const [view, setView] = useState<'folder' | 'member'>('folder')
  const [editOnly, setEditOnly] = useState(false)
  const [returnTo, setReturnTo] = useState<ReviewTarget>()
  const actionRef = useRef<HTMLButtonElement>(null)
  function review(target: ReviewTarget) {
    setReturnTo(target)
    onReview(target.folder)
  }
  useLayoutEffect(() => {
    title.current?.focus()
  }, [folderId])
  const refreshRef = useCallback((node: HTMLButtonElement | null) => {
    if (!node) return
    return () => {
      if (node.matches(':focus')) title.current?.focus()
    }
  }, [])
  const reviewRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    return () => {
      if (node.matches(':focus-within')) title.current?.focus()
    }
  }, [])
  const ready = !refreshing && folders.isSuccess && folders.fetchStatus === 'idle'
  const report = useQuery({
    queryKey: ['family', 'outgoing', folders.dataUpdatedAt, folders.data?.myFolders],
    queryFn: ({ signal }) => readOutgoing(folders.data!.myFolders, signal),
    enabled: ready && !folderId,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    // The parent folder list drives automatic refreshes.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const paused = folders.fetchStatus === 'paused' || (!folderId && report.fetchStatus === 'paused')
  const failed = folders.isError || (ready && (folderId ? !selected?.canShare : report.isError))
  const checked = ready && report.isSuccess && report.fetchStatus === 'idle'
  // Keep focus on the heading if access disappeared, or wherever the owner
  // moved it while the report was being checked.
  useLayoutEffect(() => {
    if (folderId || !returnTo || !checked) return
    if (title.current?.matches(':focus')) actionRef.current?.focus()
    setReturnTo(undefined)
  }, [folderId, returnTo, checked])
  const [previous, setPrevious] = useState(false)
  useEffect(() => {
    if (!folderId && checked) setPrevious(true)
  }, [folderId, checked])
  return (
    <section
      className="@container mx-auto max-w-4xl min-w-0 space-y-3 wrap-anywhere"
      aria-label="Outgoing folder access"
    >
      <h2 ref={title} tabIndex={-1} className="text-title-large font-semibold wrap-anywhere">
        {folderId ? (selected?.name ?? 'Review access') : 'Shared by me'}
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <PillButton tone="quiet" disabled={busy} onClick={onBack}>
          {folderId ? 'Back to shared by me' : 'Back to My files'}
        </PillButton>
        {!folderId && checked && report.data.length > 0 && (
          <SegmentedControl
            label="Group access"
            value={view}
            onChange={setView}
            options={[
              { value: 'folder', label: 'By folder' },
              { value: 'member', label: 'By member' },
            ]}
            className="max-w-full @max-[14rem]:p-1 [&>button]:flex-auto [&>button]:px-2"
          />
        )}
        {(!folderId || failed || paused) && (
          <PillButton ref={refreshRef} disabled={busy} onClick={onRefresh}>
            Refresh access
          </PillButton>
        )}
      </div>
      {paused || failed ? (
        <p role="alert">
          {previous ? 'Previous sharing details are out of date. ' : ''}
          {paused
            ? 'Reading access is paused.'
            : 'Current sharing information is unavailable.'}{' '}
          Refresh access to check again.
        </p>
      ) : folderId && ready ? (
        // Discard any unconfirmed choice with the old owner list.
        <div
          key={JSON.stringify([folderId, selected?.name, folders.dataUpdatedAt])}
          ref={reviewRef}
        >
          {children}
        </div>
      ) : !checked || folderId ? (
        <p role="status">Checking folder access…</p>
      ) : report.data.length === 0 ? (
        <p role="status">No personal folders are currently shared with other members.</p>
      ) : (
        <>
          <p className="text-body-small text-on-surface-variant">
            View allows downloads. Edit also allows adding files and folders.
          </p>
          {view === 'member' ? (
            <MemberAccess
              rows={report.data}
              editOnly={editOnly}
              onFilter={() => setEditOnly(!editOnly)}
              onReview={review}
              returnTo={returnTo}
              actionRef={actionRef}
            />
          ) : (
            report.data.map((row) => (
              <TonalSurface key={row.id} className="space-y-3 p-4 @max-[14rem]:p-1">
                <h3 className="text-title-medium font-semibold wrap-anywhere">{row.name}</h3>
                <ul className="space-y-2">
                  {row.shares.map((member) => (
                    <li key={member.id} className="flex flex-wrap justify-between gap-2">
                      <span className="min-w-0 wrap-anywhere">{member.name}</span>
                      <strong>{member.access === 'edit' ? 'Edit' : 'View'}</strong>
                    </li>
                  ))}
                </ul>
                <PillButton
                  aria-label={'Review access for ' + row.name}
                  ref={returnTo?.folder === row.id ? actionRef : undefined}
                  onClick={() => review({ folder: row.id })}
                >
                  Review access
                </PillButton>
              </TonalSurface>
            ))
          )}
        </>
      )}
    </section>
  )
}
