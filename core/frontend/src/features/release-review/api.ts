import { ApiError, request } from '@/shared/api'

import { type Action, entries, type Entry, matched, type Target, validTarget } from './model'

const base = '/api/v1/store/releases'
function path(target: Target) {
  if (!validTarget(target)) throw new Error()
  return base + '/' + encodeURIComponent(target.app) + '/' + encodeURIComponent(target.version)
}
function read(url: string, signal: AbortSignal, body?: object) {
  signal.throwIfAborted()
  return request<unknown>(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    cache: 'no-store',
    mode: 'same-origin',
    redirect: 'error',
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  })
}
export async function list(signal: AbortSignal) {
  return entries(await read(base, signal))
}
export async function lookup(target: Target, signal: AbortSignal) {
  return entries(await read(path(target), signal), target).rows[0]
}
export async function check(pin: Entry, signal: AbortSignal) {
  const match = matched(await read(path(pin) + '/review/' + pin.revision, signal))
  const current = await lookup(pin, signal)
  if (
    !current ||
    current.revision !== pin.revision ||
    current.status !== 'recorded' ||
    current.expires !== pin.expires
  )
    throw new Error()
  return match
}
export function denied(error: unknown) {
  return error instanceof ApiError && [401, 403].includes(error.status)
}
export async function record(target: Target, action: Action, body: object, signal: AbortSignal) {
  let note = 'Decision response lost. Check the current record before deciding again.'
  try {
    if ((await read(path(target) + '/' + action, signal, body)) === undefined)
      note = 'Decision recorded.'
  } catch (error) {
    if (denied(error)) throw error
    if (error instanceof ApiError) {
      if ([400, 415].includes(error.status)) note = 'Invalid decision. Check the input.'
      if (error.status === 409) note = 'Decision not confirmed. Review the latest record.'
      if (error.status === 503) note = 'Service unavailable. Decision unconfirmed.'
    }
  }
  return { pin: await lookup(target, signal), note }
}

export function historyPage(pin: Entry, signal: AbortSignal, before?: string) {
  return read(path(pin) + '/history/' + pin.revision + (before ? '/before/' + before : ''), signal)
}
