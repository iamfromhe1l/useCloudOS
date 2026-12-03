import { Progress, Spinner } from '@usecloud/ui'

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
    const label = 'Reading staged data for the backup engine'
    return (
      <div className="grid min-w-0 flex-1 basis-48 gap-2">
        <p role="status">{label}</p>
        <Progress label={label} value={(sent / progress.total) * 100} />
        <p className="text-sm text-on-surface-variant">
          {bytes.format(sent)} of {bytes.format(progress.total)} bytes read from staging
        </p>
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-1 basis-48 items-center gap-3" role="status">
      <Spinner />
      {checking
        ? 'Reading repository data…'
        : progress?.phase === 'preparing'
          ? 'Preparing backup data…'
          : progress?.phase === 'finalizing'
            ? 'Waiting for snapshot confirmation…'
            : 'Writing encrypted backup…'}
    </div>
  )
}
