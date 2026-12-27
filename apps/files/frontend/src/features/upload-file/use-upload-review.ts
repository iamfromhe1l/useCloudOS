import { useLayoutEffect, useRef, useState } from 'react'

import type { FileEntry, StorageRoot } from '@/entities/file-entry'
import { api } from '@/shared/api'

import type { UploadItem } from './upload-plan'

export type Report = {
  name: string
  state: 'ready' | 'active' | 'uploaded' | 'unknown' | 'error' | 'cancelled'
  detail: string
  original?: UploadItem
}

type Check = { message: string; names?: Set<string>; limit?: number }

export async function readDestination(path: string, signal: AbortSignal): Promise<Check> {
  const query = new URLSearchParams({ path, sort: 'name', hidden: '1', offset: '0', limit: '100' })
  const page = await api.request<{ entries: FileEntry[]; total: number; offset: number }>(
    '/entries?' + query.toString().replaceAll('.', '%2E'),
    { signal, cache: 'no-store' },
  )
  const names = new Set(page.entries.map((entry) => entry.name))
  if (
    page.offset !== 0 ||
    names.size !== page.total ||
    page.entries.length !== page.total ||
    page.entries.some(
      (entry) => !entry.name || entry.path !== (path ? path + '/' : '') + entry.name,
    )
  )
    return { message: 'Incomplete folder listing. Check the folder manually before trying again.' }
  const root = await api.request<StorageRoot>('/root', { signal, cache: 'no-store' })
  if (root.writable !== true || !Number.isSafeInteger(root.maxUploadBytes))
    return { message: 'Writing is unavailable. Check access before trying again.', names }
  return {
    message:
      'Folder checked. Matching names do not verify file contents. Retrying checks again and never replaces a file.',
    names,
    limit: root.maxUploadBytes,
  }
}

function eligible(check: Check, report: Report) {
  return (
    report.original &&
    check.limit !== undefined &&
    report.original.file.size <= check.limit &&
    check.names?.has(report.name) === false
  )
}

export function useUploadReview(
  path: string,
  enabled: boolean,
  reports: Report[],
  retry: (index: number, item: UploadItem) => void,
) {
  const [result, setResult] = useState<Check>()
  const [checking, setChecking] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useLayoutEffect(() => {
    function reset() {
      pending.current?.abort()
      pending.current = null
      setChecking(false)
      setResult(undefined)
    }
    if (!enabled) reset()
    window.addEventListener('offline', reset)
    window.addEventListener('online', reset)
    return () => {
      pending.current?.abort()
      window.removeEventListener('offline', reset)
      window.removeEventListener('online', reset)
    }
  }, [enabled, path])
  async function check(index?: number) {
    if (!enabled || pending.current) return
    if (!navigator.onLine) {
      setResult({ message: 'Offline. Reconnect before checking the destination.' })
      return
    }
    const controller = new AbortController()
    pending.current = controller
    setChecking(true)
    try {
      const next = await readDestination(path, controller.signal)
      if (controller.signal.aborted) return
      setResult(next)
      if (index !== undefined) {
        const report = reports[index]
        if (report?.original && eligible(next, report) && navigator.onLine)
          retry(index, report.original)
      }
    } catch {
      if (!controller.signal.aborted)
        setResult({
          message: 'Could not check the destination. No files were sent. Try checking again.',
        })
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null
        setChecking(false)
      }
    }
  }
  return {
    checking,
    check,
    message: checking ? 'Checking folder…' : result?.message,
    available: enabled,
    present: (name: string) => result?.names?.has(name),
    canRetry: (report: Report | undefined) =>
      enabled && result && report && eligible(result, report),
  }
}
export type UploadReview = ReturnType<typeof useUploadReview>
