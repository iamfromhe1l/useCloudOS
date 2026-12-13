import { type ReactNode } from 'react'

/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- A named scroll region must be keyboard focusable. */
export function FolderContents({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label="Folder contents"
      tabIndex={0}
      className="min-h-0 flex-1 overflow-auto px-2 focus-visible:outline-offset-[-2px] sm:px-5"
      aria-busy={busy}
    >
      {children}
    </div>
  )
}
/* eslint-enable jsx-a11y/no-noninteractive-tabindex */
