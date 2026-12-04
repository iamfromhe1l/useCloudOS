import { ApiError } from '@/shared/api'

type UpdateFailureKind = 'rolled-back' | 'rejected' | 'recovery-required' | 'stale' | 'unknown'

interface UpdateFailureDescription {
  kind: UpdateFailureKind
  message: string
  allowRetry: boolean
}

export function describeUpdateFailure(error: unknown): UpdateFailureDescription {
  if (error instanceof ApiError) {
    if (error.code === 'UPDATE_ROLLED_BACK') {
      return {
        kind: 'rolled-back',
        message:
          'The update failed. The previous version is running again. Review the package before retrying.',
        allowRetry: true,
      }
    }
    if (error.code === 'UPDATE_SNAPSHOT_CHANGED') {
      return {
        kind: 'rejected',
        message: 'The installed application changed. Review the version and permissions again.',
        allowRetry: true,
      }
    }
    if (error.code === 'UPDATE_REJECTED') {
      return {
        kind: 'rejected',
        message:
          'The update was not applied. Review the package, publisher trust and permissions before retrying.',
        allowRetry: true,
      }
    }
    if (error.code === 'UPDATE_RECOVERY_REQUIRED') {
      return {
        kind: 'recovery-required',
        message: 'The update requires manual recovery. Please contact your administrator.',
        allowRetry: false,
      }
    }
    if (error.status === 404) {
      return {
        kind: 'stale',
        message:
          'This update candidate is no longer available. Please review the available updates again.',
        allowRetry: false,
      }
    }
  }
  return {
    kind: 'unknown',
    message:
      'The update outcome could not be confirmed. Check the installed version before continuing.',
    allowRetry: false,
  }
}
