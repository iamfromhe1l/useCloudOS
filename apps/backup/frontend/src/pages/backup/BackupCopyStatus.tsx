import { OperationProgress } from '@usecloud/ui'

import type { CopyProgress } from '@/shared/api'

export function BackupCopyStatus({
  progress,
  checking,
}: {
  progress?: CopyProgress
  checking: boolean
}) {
  if (!checking && progress?.phase === 'sending' && progress.total) {
    const sent = progress.bytes ?? 0
    const bytes = new Intl.NumberFormat()
    return (
      <OperationProgress
        className="min-w-0 flex-1 basis-48"
        label="Reading staged data for the backup engine"
        value={(sent / progress.total) * 100}
        detail={`${bytes.format(sent)} of ${bytes.format(progress.total)} bytes read from staging`}
      />
    )
  }

  return (
    <OperationProgress
      className="min-w-0 flex-1 basis-48 gap-3"
      label={
        checking
          ? 'Reading repository data…'
          : progress?.phase === 'preparing'
            ? 'Preparing backup data…'
            : progress?.phase === 'finalizing'
              ? 'Waiting for snapshot confirmation…'
              : 'Writing encrypted backup…'
      }
    />
  )
}
