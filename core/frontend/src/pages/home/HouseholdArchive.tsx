import { Link } from 'react-router-dom'

import { buttonClassName } from '@/shared/ui'

export function HouseholdArchive({
  route,
  permissions,
}: {
  route: string
  permissions?: string[]
}) {
  const read = permissions?.includes('storage.shared.read')
  const write = permissions?.includes('storage.shared.write')
  return (
    <details className="col-span-full rounded-shape-panel bg-surface-container-high px-4 text-on-surface">
      <summary className="text-title-small cursor-pointer py-3 font-semibold">
        Household archive
      </summary>
      <div className="max-w-prose space-y-3 pb-4 text-body-small">
        {!read ? (
          <p>
            {permissions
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
            <Link className={buttonClassName({ tone: 'quiet' })} to={route}>
              {write ? 'Open Files to choose a folder' : 'Open Files to browse'}
            </Link>
          </>
        )}
      </div>
    </details>
  )
}
