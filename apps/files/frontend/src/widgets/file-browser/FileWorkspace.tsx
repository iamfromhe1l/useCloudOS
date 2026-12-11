import { Icon } from '@usecloud/ui'
import type { PropsWithChildren, RefObject } from 'react'

/** One confirmed location, not a catalogue of unsupported destinations. */
export function FileWorkspace({
  path,
  navigate,
  dropTarget,
  children,
}: PropsWithChildren<{
  path: string
  navigate: (path: string) => void
  dropTarget: RefObject<HTMLDivElement | null>
}>) {
  return (
    <div ref={dropTarget} className="files-workspace relative h-full min-h-0 min-w-0 bg-surface">
      <div className="files-layout h-full min-h-0">
        <aside className="files-rail" aria-label="Storage locations">
          <p className="text-label-medium text-on-surface-variant">Storage</p>
          <button
            type="button"
            aria-label="Open Shared storage root"
            aria-current={!path ? 'location' : undefined}
            onClick={() => navigate('')}
            className="flex min-h-11 min-w-0 items-center gap-3 rounded-shape-medium bg-secondary-container px-3 py-2 text-left text-label-large text-on-secondary-container"
          >
            <Icon name="hardDrive" className="size-5 shrink-0" />
            <span className="wrap-anywhere">Shared storage</span>
          </button>
          {path && (
            <div className="min-w-0 space-y-1 px-3 py-2">
              <p className="text-label-medium text-on-surface-variant">Current folder</p>
              <p className="text-body-medium wrap-anywhere">{path}</p>
            </div>
          )}
        </aside>
        <div className="files-main flex min-h-0 min-w-0 flex-col">{children}</div>
      </div>
    </div>
  )
}
