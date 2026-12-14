import { planRoute } from '@/shared/api'

export function BackupRecoveryKit({
  planId,
  snapshot,
  hasSnapshots,
  repositoryBlocked,
}: {
  planId: string
  snapshot: string
  hasSnapshots: boolean
  repositoryBlocked: boolean
}) {
  return (
    <section className="grid gap-2 border-t border-outline-variant pt-4" aria-label="Recovery kit">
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
            To recover without useCloudOS, prepare a complete repository copy separately. Settings →
            Backup repository explains where the repository is stored and provides the recovery
            password; it does not export the repository. Store them separately from this guide.
          </p>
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
