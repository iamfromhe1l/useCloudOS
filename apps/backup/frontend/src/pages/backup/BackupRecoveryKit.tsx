import type { Ref } from 'react'

import { planRoute } from '@/shared/api'

export function BackupRecoveryKit({
  planId,
  snapshot,
  hasSnapshots,
  repositoryBlocked,
  ref,
}: {
  planId: string
  snapshot: string
  hasSnapshots: boolean
  repositoryBlocked: boolean
  ref?: Ref<HTMLElement>
}) {
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className="grid gap-2 border-t border-outline-variant pt-4"
      aria-label="Recovery kit"
    >
      <h3 className="font-medium">Recovery kit</h3>
      {!hasSnapshots ? (
        <p>
          {repositoryBlocked
            ? 'Recovery instructions will be available after a restore point is confirmed.'
            : 'Create a backup before exporting recovery instructions.'}
        </p>
      ) : (
        <>
          <p>
            The download exports recovery instructions for the selected date, not your files. To
            restore on another computer you need both of the following, stored separately from this
            guide:
          </p>
          <dl className="grid gap-2">
            <div>
              <dt className="font-medium">Repository copy</dt>
              <dd>
                Keep a complete copy of the backup repository outside this NAS. The instructions do
                not include a copy and do not verify one on another computer.
              </dd>
            </div>
            <div>
              <dt className="font-medium">Recovery password</dt>
              <dd>
                Settings → Backup repository explains where the repository is stored and provides
                the recovery password. It does not export the repository.
              </dd>
            </div>
          </dl>
          {snapshot ? (
            <a
              className="w-fit text-primary underline"
              href={'/api/apps/backup/' + planRoute('recovery-kit', planId, { snapshot })}
            >
              Download recovery instructions
            </a>
          ) : (
            <p>Choose a backup date to export its instructions.</p>
          )}
        </>
      )}
    </section>
  )
}
