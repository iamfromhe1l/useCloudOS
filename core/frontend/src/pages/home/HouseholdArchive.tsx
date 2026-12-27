import { type RefObject, useLayoutEffect, useRef } from 'react'
import { useLinkClickHandler } from 'react-router-dom'

import { buttonClassName } from '@/shared/ui'

export function HouseholdArchive({
  route,
  confirmed,
  fallback,
  permissions,
}: {
  route?: string
  confirmed: boolean
  fallback: RefObject<HTMLHeadingElement | null>
  permissions?: string[]
}) {
  const read = permissions?.includes('storage.shared.read')
  const write = permissions?.includes('storage.shared.write')
  const summary = useRef<HTMLElement>(null)
  const focused = useRef(false)
  const navigate = useLinkClickHandler(route ?? '.')
  useLayoutEffect(() => {
    if (focused.current && document.activeElement === document.body) {
      focused.current = false
      const target = summary.current ?? fallback.current
      target?.focus()
    }
  }, [route, read, fallback])
  if (!route) return null
  return (
    <details
      onFocusCapture={() => {
        focused.current = true
      }}
      onBlurCapture={() => {
        focused.current = false
      }}
      className="col-span-full rounded-shape-panel bg-surface-container-high px-4 text-on-surface"
    >
      <summary ref={summary} className="text-title-small cursor-pointer py-3 font-semibold">
        Household archive
      </summary>
      <div className="max-w-prose space-y-3 pb-4 text-body-small">
        {!read ? (
          <p>
            {confirmed && permissions
              ? 'This account cannot browse Shared storage.'
              : 'Shared storage access is unconfirmed.'}
          </p>
        ) : (
          <>
            <p>Shared storage is visible to others with access. Keep private files out.</p>
            {write ? (
              <>
                <ol className="list-decimal space-y-2 ps-5">
                  <li>
                    In Files, open a folder in Shared storage or use <strong>New folder</strong>.
                    Try Documents, Photos and scans, or Receipts by year.
                  </li>
                  <li>
                    Check the folder, then use <strong>Upload files</strong> to select what to
                    share.
                  </li>
                  <li>Wait for confirmation and check the folder.</li>
                </ol>
                <p>
                  Sorting later? In a folder, try{' '}
                  <strong>View → Use this folder as session inbox</strong> if available. It moves
                  nothing automatically.
                </p>
              </>
            ) : (
              <p>You can browse Shared storage. Uploads require write access.</p>
            )}
            <p>
              Saving to the server does not confirm a backup. Keep originals until you verify a
              separate copy.
            </p>
            {/* Keep the focused node during a refresh, but remove every navigation path. */}
            <a
              className={buttonClassName({ tone: 'quiet' })}
              href={confirmed ? route : undefined}
              role={confirmed ? undefined : 'link'}
              tabIndex={0}
              aria-disabled={!confirmed}
              onClick={confirmed ? navigate : undefined}
            >
              {!confirmed
                ? 'Shared storage access unconfirmed'
                : write
                  ? 'Open Files to choose a folder'
                  : 'Open Files to browse'}
            </a>
          </>
        )}
      </div>
    </details>
  )
}
