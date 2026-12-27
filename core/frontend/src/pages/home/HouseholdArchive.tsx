import { type RefObject, useLayoutEffect, useRef } from 'react'
import { useLinkClickHandler } from 'react-router-dom'

import { buttonClassName, Icon } from '@/shared/ui'

import styles from './HomeOverview.module.css'

const steps = [
  ['folder', 'Choose a folder', 'Open or create one in Shared storage.'],
  ['upload', 'Upload files', 'Select documents, photos, scans or receipts.'],
  ['checkCircle', 'Check the folder', 'Wait for upload confirmation.'],
] as const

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
      data-household-archive=""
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
      <div className="space-y-3 pb-4 text-body-small">
        {!read ? (
          <p>
            {confirmed && permissions
              ? 'This account cannot browse Shared storage.'
              : 'Shared storage access is unconfirmed.'}
          </p>
        ) : (
          <>
            {write ? (
              <ol className={styles.archiveSteps}>
                {steps.map(([icon, title, hint], index) => (
                  <li key={icon}>
                    <Icon name={icon} className="size-6 shrink-0 text-primary" />
                    <div>
                      <strong className="text-title-small">
                        {index + 1}. {title}
                      </strong>
                      <p className="text-on-surface-variant">{hint}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p>You can browse Shared storage. Uploads require write access.</p>
            )}
            <div className="space-y-1">
              <p className="flex items-start gap-2">
                <Icon name="info" className="size-5 shrink-0" />
                Shared files are visible to others with access. Keep private items out.
              </p>
              <p className="flex items-start gap-2">
                <Icon name="backup" className="size-5 shrink-0" />
                Uploading does not confirm a backup. Keep your originals.
              </p>
            </div>
            {/* Keep the focused node during a refresh, but remove every navigation path. */}
            <a
              className={buttonClassName({ tone: confirmed ? 'primary' : 'neutral' })}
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
            {write && (
              <details>
                <summary className="cursor-pointer py-3 font-semibold">Sort later</summary>
                <p>
                  In a folder, try <strong>View → Use this folder as session inbox</strong>.
                  This temporary shortcut moves nothing automatically.
                </p>
              </details>
            )}
          </>
        )}
      </div>
    </details>
  )
}
