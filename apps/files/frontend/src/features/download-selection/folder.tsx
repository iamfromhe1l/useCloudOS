import { StatusChip } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'

/** Local UI boundary. Resolve only after checking the entire archive, CRCs and lengths. */
export interface FolderArchiveAdapter {
  supportsHidden: boolean
  prepare: (path: string, includeHidden: boolean, signal: AbortSignal) => Promise<Blob>
}

export interface FolderRequest {
  path: string
  adapter: FolderArchiveAdapter
}

export function FolderScope({
  path,
  includeHidden,
  change,
  pending,
}: {
  path: string
  includeHidden: boolean
  change?: (value: boolean) => void
  pending: boolean
}) {
  return (
    <>
      <Dialog.Description className="text-body-medium text-on-surface-variant">
        Includes nested files and empty folders. Contents may change during preparation.
      </Dialog.Description>

      <div className="flex min-w-0 flex-col gap-2 rounded-shape-medium bg-surface-container p-3 text-body-small wrap-anywhere">
        <bdi className="text-title-medium">
          Shared/
          <wbr />
          {path}
        </bdi>
        <div className="flex flex-wrap gap-2">
          <StatusChip tone="neutral">ZIP</StatusChip>
          <span>Up to 32 MiB of file data</span>
        </div>
        <span>1,024 items · 32 levels · 33 MiB ZIP limit</span>
        {change ? (
          <label className="flex min-h-11 items-center gap-2 text-body-medium">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary"
              checked={includeHidden}
              disabled={pending}
              onChange={(e) => change(e.target.checked)}
            />
            Include hidden items
          </label>
        ) : (
          <span>{includeHidden ? 'Hidden items included' : 'Hidden items excluded'}</span>
        )}
      </div>
    </>
  )
}
