import { useQuery } from '@tanstack/react-query'
import { Dialog, DialogFrame } from '@usecloud/ui/overlays'
import { lazy, Suspense } from 'react'

import { request } from '@/shared/api'
import { Icon, PillButton } from '@/shared/ui'

const Review = lazy(() => import('./Review'))
export function ReleaseReview() {
  const session = useQuery<{ id: string; role: string }>({
    queryKey: ['session'],
    queryFn: ({ signal }) => request<{ id: string; role: string }>('/api/v1/session', { signal }),
    enabled: false,
  })
  const id = session.data?.id
  if (
    !session.isSuccess ||
    session.data.role !== 'admin' ||
    typeof id !== 'string' ||
    !id.trim() ||
    id === 'development'
  )
    return null
  return (
    <Dialog.Root key={id}>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-shape-panel bg-surface-container-high p-4">
        <div className="min-w-0 flex-auto basis-48">
          <h3 className="text-title-medium font-semibold">Local archives</h3>
          <p className="text-body-small text-on-surface-variant">
            Check a signed release without installing it.
          </p>
        </div>
        <Dialog.Trigger asChild>
          <PillButton tone="quiet" icon={<Icon name="folder" className="size-5 shrink-0" />}>
            Review releases
          </PillButton>
        </Dialog.Trigger>
      </div>
      <DialogFrame
        title="Local archives"
        description="Offline verification only. Installation is blocked."
        className="max-h-[90dvh] overflow-auto text-body-medium"
        actions={
          <Dialog.Close asChild>
            <PillButton tone="quiet">Close</PillButton>
          </Dialog.Close>
        }
      >
        <Suspense fallback={<p role="status">Loading…</p>}>
          <Review checking={session.fetchStatus !== 'idle'} />
        </Suspense>
      </DialogFrame>
    </Dialog.Root>
  )
}
