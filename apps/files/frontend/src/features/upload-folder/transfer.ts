import { ApiError } from '@usecloud/app-sdk'

import type { StorageRoot } from '@/entities/file-entry'
import { api, uploadFile } from '@/shared/api'
import { UploadRequestError } from '@/shared/api/upload-request-error'

import type { Plan, Step } from './plan'

export const conflict = 'Already exists. Nothing was replaced.'
export const denied = 'Write access unavailable.'
export const unknown = 'Unknown result. Check Shared storage before trying again.'

async function checkDestination(plan: Plan, signal: AbortSignal) {
  const root = await api.request<StorageRoot>('/root', { signal })
  if (root.writable !== true) return denied
  if (
    !Number.isSafeInteger(root.maxUploadBytes) ||
    root.maxUploadBytes <= 0 ||
    plan.bytes > root.maxUploadBytes ||
    !Number.isSafeInteger(root.availableBytes) ||
    plan.bytes > root.availableBytes
  )
    return 'Check available space and the upload limit.'
  const query = new URLSearchParams({
    path: plan.destination,
    hidden: '1',
    q: plan.root,
    limit: '100',
  })
  const page = await api.request<{
    entries: { name: string; path: string }[]
    total: number
    offset: number
  }>('/entries?' + query.toString().replaceAll('.', '%2E'), { signal })
  if (
    !Array.isArray(page.entries) ||
    page.offset !== 0 ||
    page.entries.length !== page.total ||
    page.total > 100 ||
    page.entries.some(
      (item) => !item.name || item.path !== [plan.destination, item.name].filter(Boolean).join('/'),
    )
  )
    return 'Destination check incomplete. No changes made.'
  if (page.entries.some((item) => item.name === plan.root)) return conflict
  return null
}

async function send(step: Step, signal: AbortSignal) {
  if (!step.file) {
    const result = await api.request<{ path: string }>('/directories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: step.path }),
      signal,
    })
    if (result?.path !== step.path) throw new Error('Missing confirmation')
    return
  }
  const task = uploadFile(step.path, step.file, () => {})
  signal.addEventListener('abort', task.cancel, { once: true })
  try {
    await task.promise
  } finally {
    signal.removeEventListener('abort', task.cancel)
  }
}

export async function transfer(
  plan: Plan,
  signal: AbortSignal,
  report: (path: string, state: string) => void,
) {
  const stopped = 'Stopped. Confirmed items remain in Shared storage.'
  try {
    signal.throwIfAborted()
    const blocked = await checkDestination(plan, signal)
    if (blocked) return blocked
  } catch {
    return 'Destination check stopped or unavailable. No changes made.'
  }
  for (const step of plan.steps) {
    if (signal.aborted || !navigator.onLine) return stopped
    report(step.path, 'Sending')
    try {
      await send(step, signal)
      report(step.path, step.file ? 'Uploaded' : 'Created')
    } catch (error) {
      const status =
        error instanceof ApiError || error instanceof UploadRequestError ? error.status : 0
      const reason =
        status === 409
          ? conflict
          : status === 403 || status === 401
            ? denied
            : [400, 404, 413, 422, 429].includes(status)
              ? 'Rejected by the server.'
              : unknown
      report(step.path, reason)
      return reason
    }
  }
  return 'Upload complete.'
}
