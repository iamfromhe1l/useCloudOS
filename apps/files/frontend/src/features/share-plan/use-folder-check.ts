import { ApiError } from '@usecloud/app-sdk'
import { useEffect, useState } from 'react'

import { api } from '@/shared/api'

import { validFolder } from './plan'

type State =
  | 'Checking…'
  | 'Read confirmed'
  | 'Check expired'
  | 'Access denied'
  | 'Folder missing'
  | 'Not confirmed'
  | 'Offline'
export function useFolderCheck(path: string) {
  const [state, setState] = useState<State>('Checking…')
  const [generation, refresh] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    function stop(reason: State) {
      clearTimeout(timeout)
      clearTimeout(expiry)
      controller.abort()
      setState(reason)
    }
    const offline = () => stop('Offline')
    const timeout = setTimeout(() => stop('Not confirmed'), 10000)
    let expiry: ReturnType<typeof setTimeout> | undefined
    async function check() {
      if (!navigator.onLine) return offline()
      if (!validFolder(path)) return stop('Not confirmed')
      try {
        const init = { signal, cache: 'no-store' } as const
        const root = await api.request<{ name: string; writable: boolean }>('/root', init)
        if (signal.aborted) return
        if (root.name !== 'Shared storage' || typeof root.writable !== 'boolean')
          return stop('Not confirmed')
        const query = new URLSearchParams({ path, sort: 'name', offset: '0', limit: '1' })
          .toString()
          .replaceAll('.', '%2E')
        const page = await api.request<{
          entries: { path: string; name: string }[]
          offset: number
          limit: number
          total: number
        }>('/entries?' + query, init)
        if (signal.aborted) return
        if (
          page.offset !== 0 ||
          page.limit !== 1 ||
          !Number.isSafeInteger(page.total) ||
          page.total < 0 ||
          !Array.isArray(page.entries) ||
          page.entries.length !== Math.min(page.total, 1) ||
          page.entries.some(
            (e) => !e.name || e.name.includes('/') || e.path !== path + '/' + e.name,
          )
        )
          return stop('Not confirmed')
        setState('Read confirmed')
        expiry = setTimeout(() => stop('Check expired'), 60000)
      } catch (e) {
        if (!signal.aborted)
          stop(
            e instanceof ApiError && [401, 403].includes(e.status)
              ? 'Access denied'
              : e instanceof ApiError && e.status === 404
                ? 'Folder missing'
                : 'Not confirmed',
          )
      } finally {
        clearTimeout(timeout)
      }
    }
    window.addEventListener('offline', offline)
    void check()
    return () => {
      controller.abort()
      clearTimeout(timeout)
      clearTimeout(expiry)
      window.removeEventListener('offline', offline)
    }
  }, [path, generation])
  return {
    state,
    recheck: () => {
      setState('Checking…')
      refresh((n) => n + 1)
    },
  }
}
