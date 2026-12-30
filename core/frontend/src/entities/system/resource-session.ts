import type { QueryClient } from '@tanstack/react-query'

import { ApiError } from '@/shared/api'

import type { SystemResources } from './types'

export const resourcesKey = ['system', 'resources'] as const
export const interval = 10_000
export type Reading = { cpu: number; ram: number }
export type Entry = { at: number; reading?: Reading }
export type Sample = {
  started: number
  ended?: number
  events: Entry[]
  truncated: boolean
}

export function validateResources(data: SystemResources) {
  const cpu = data?.cpu
  const ram = data?.memory
  const percent = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100
  if (
    !percent(cpu?.usage_percent) ||
    !percent(ram?.usage_percent) ||
    !Number.isSafeInteger(cpu.logical_cores) ||
    cpu.logical_cores < 1 ||
    ![ram.total_bytes, ram.available_bytes, ram.used_bytes].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    !ram.total_bytes ||
    ram.used_bytes !== ram.total_bytes - ram.available_bytes ||
    ram.usage_percent !== Math.round((ram.used_bytes / ram.total_bytes) * 100 * 10) / 10
  )
    throw new Error('Invalid system resource reading')
  return data
}

type Actor = { id: string; role: string }
function owner(client: QueryClient) {
  const session = client.getQueryState<Actor>(['session'])
  const actor = session?.data
  if (
    session?.status === 'success' &&
    !session.fetchFailureCount &&
    typeof actor?.id === 'string' &&
    actor.id.trim() &&
    typeof actor.role === 'string' &&
    actor.role.trim()
  )
    return JSON.stringify([actor.id, actor.role])
}

// Subscribe only to completed network fetches started during this observation.
// A cache hit, manual write or an already pending fetch is not a new reading.
export function observeResources(
  client: QueryClient,
  minutes: number,
  publish: (s?: Sample) => void,
) {
  const actor = owner(client)
  if (!actor || document.hidden || ![1, 2, 3, 4, 5].includes(minutes)) {
    publish()
    return
  }
  const started = performance.now()
  const duration = minutes * 60_000
  let sample: Sample = { started: Date.now(), events: [], truncated: false }
  let pending = false
  let disposed = false
  let silence: ReturnType<typeof setTimeout>
  const deadline = setTimeout(stop, duration)
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    const key = event.query.queryKey
    if (key[0] === 'session') {
      if (event.type === 'removed' || owner(client) !== actor) clear()
      return
    }
    if (key.length !== 2 || key[0] !== resourcesKey[0] || key[1] !== resourcesKey[1]) return
    if (event.type === 'removed') return clear()
    if (event.type !== 'updated') return
    const action = event.action
    if (
      (action.type === 'failed' || action.type === 'error') &&
      action.error instanceof ApiError &&
      [401, 403].includes(action.error.status)
    )
      return clear()
    if (disposed || sample.ended !== undefined) return
    if (action.type === 'fetch') pending = true
    if (pending && action.type === 'failed') return record()
    if (!pending || (action.type !== 'success' && action.type !== 'error')) return
    if (action.type === 'success' && action.manual) return
    pending = false
    if (action.type === 'error') return record()
    const { cpu, memory } = action.data as SystemResources
    record({ cpu: cpu.usage_percent, ram: memory.usage_percent })
  })
  function record(reading?: Reading) {
    if (disposed || sample.ended !== undefined) return
    if (owner(client) !== actor || document.hidden) return clear()
    if (performance.now() - started >= duration) return stop()
    clearTimeout(silence)
    const events = sample.events
    if (!reading && events.length && !events.at(-1)?.reading) return
    sample = {
      ...sample,
      events: [...events.slice(-59), { at: Date.now(), reading }],
      truncated: sample.truncated || events.length >= 60,
    }
    publish(sample)
    if (reading) armGap()
  }
  function armGap() {
    silence = setTimeout(() => record(), interval * 1.5)
  }
  function stop() {
    if (disposed || sample.ended !== undefined) return
    if (document.hidden || owner(client) !== actor) return clear()
    clearTimeout(deadline)
    clearTimeout(silence)
    sample = { ...sample, ended: Date.now() }
    publish(sample)
  }
  function dispose() {
    disposed = true
    clearTimeout(deadline)
    clearTimeout(silence)
    unsubscribe()
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pagehide', clear)
  }
  function clear() {
    if (disposed) return
    dispose()
    publish()
  }
  function visibility() {
    if (document.hidden) clear()
  }
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', clear)
  armGap()
  publish(sample)
  return { stop, dispose }
}
