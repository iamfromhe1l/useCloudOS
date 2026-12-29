import { useCallback, useEffect, useRef, useState } from 'react'

import type { ContentChange, SharedAccess } from './types'

type Refresh = () => Promise<{ isSuccess: boolean }>
type ConfirmedShare = {
  folderId: string
  folderName: string
  member: string
  access?: SharedAccess
}
const idle: ContentChange = { status: 'idle' }

// State belongs to the current visible location; asynchronous responses from
// prior locations never become a success notice for a different folder.
export function useFamilyOperations(onPendingChange?: (pending: boolean) => void) {
  const [contentChange, setContentChange] = useState<ContentChange>(idle)
  const [sharePending, setSharePending] = useState(false)
  const [shareError, setShareError] = useState<string>()
  const [shareSuccess, setShareSuccess] = useState<ConfirmedShare>()
  const mounted = useRef(false)
  const epoch = useRef(0)
  const contentBusy = useRef(false)
  const sharingBusy = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const reset = useCallback((notice?: string) => {
    epoch.current++
    setContentChange(notice ? { status: 'error', message: notice } : idle)
    setShareError(undefined)
    setShareSuccess(undefined)
  }, [])
  const runContent = async (
    operation: () => Promise<unknown>,
    refresh: Refresh,
    message: string,
  ) => {
    if (contentBusy.current || sharingBusy.current) return
    contentBusy.current = true
    onPendingChange?.(true)
    const started = epoch.current
    const current = () => mounted.current && epoch.current === started
    setContentChange({ status: 'pending' })
    try {
      await operation()
      if (!current()) return
      const result = await refresh()
      if (current())
        setContentChange(
          result.isSuccess
            ? { status: 'success', message }
            : {
                status: 'error',
                message: 'The refreshed list is unavailable; the change cannot be confirmed here.',
              },
        )
    } catch {
      if (current()) {
        await refresh()
        if (current())
          setContentChange({
            status: 'error',
            message:
              'The change could not be confirmed. Check the current list before trying again.',
          })
      }
    } finally {
      contentBusy.current = false
      onPendingChange?.(false)
    }
  }
  const runSharing = async (
    operation: () => Promise<unknown>,
    confirm: () => Promise<ConfirmedShare | undefined>,
  ) => {
    if (sharingBusy.current || contentBusy.current) return
    sharingBusy.current = true
    onPendingChange?.(true)
    const started = epoch.current
    const current = () => mounted.current && epoch.current === started
    setSharePending(true)
    setShareError(undefined)
    setShareSuccess(undefined)
    try {
      await operation()
      if (!current()) return
      const result = await confirm()
      if (!current()) return
      if (result) setShareSuccess(result)
      else setShareError('The current sharing list does not confirm the requested change.')
    } catch {
      if (current())
        setShareError('The sharing change could not be confirmed. Refresh before trying again.')
    } finally {
      sharingBusy.current = false
      onPendingChange?.(false)
      if (mounted.current) setSharePending(false)
    }
  }
  return {
    contentChange,
    sharePending,
    shareError,
    shareSuccess,
    reset,
    runContent,
    runSharing,
    clearShareSuccess: useCallback(() => setShareSuccess(undefined), []),
    clearShareNotice: () => {
      setShareError(undefined)
      setShareSuccess(undefined)
    },
  }
}
