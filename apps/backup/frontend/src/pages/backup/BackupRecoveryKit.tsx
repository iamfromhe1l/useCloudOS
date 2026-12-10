import { planRoute } from '@/shared/api'

export function BackupRecoveryKit({
  planId,
  snapshot,
  hasSnapshots,
}: {
  planId: string
  snapshot: string
  hasSnapshots: boolean
}) {
  return (
    <section className="grid gap-2 border-t border-outline-variant pt-4" aria-label="Recovery kit">
      <h3 className="font-medium">Recovery kit</h3>
      {!hasSnapshots ? (
        <p>Create a backup before exporting recovery instructions.</p>
      ) : (
        <>
          <p>
            To recover without useCloudOS, keep a copy of the repository and the recovery password
            from Settings → Backup repository. Store them separately from this guide.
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
