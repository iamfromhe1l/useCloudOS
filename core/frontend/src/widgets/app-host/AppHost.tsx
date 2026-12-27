import { useQueryClient } from '@tanstack/react-query'
import type { ApplicationElement, HostContext } from '@usecloud/app-sdk'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { type InstalledApplication, useApplications } from '@/entities/application'
import { notificationKeys } from '@/entities/notification'
import { request } from '@/shared/api'
import { useTheme } from '@/shared/config/theme'
import { EmptyState, LoadingState } from '@/shared/ui'

import { ApplicationRecovery } from './ApplicationRecovery'
import { currentInstallation } from './installed-identity'
import { loadApplication, RegistrationConflict } from './load-application'

export function AppHost({
  application,
  route,
}: {
  application: InstalledApplication
  route: string
}) {
  const mount = useRef<HTMLDivElement>(null)
  const element = useRef<ApplicationElement | null>(null)
  const eventSources = useRef(new Set<EventSource>())
  const [failure, setFailure] = useState<'load' | 'render' | 'conflict' | null>(null)
  const [loading, setLoading] = useState(true)

  const navigate = useNavigate()
  const client = useQueryClient()
  const applications = useApplications()
  const { resolvedMode } = useTheme()
  const m = application.manifest
  const base = '/app-assets/' + m.metadata.id + '/' + m.metadata.version + '/'
  const navigation = useMemo(
    () => ({
      open: (id: string) => {
        const app = applications.find((a) => a.id === id)
        if (app?.route) navigate(app.route)
      },
      setRoute: (path: string) => {
        const prefix = '/apps/' + m.metadata.id
        // A retained/lazy old view must not pull the shell back after navigation.
        if (
          window.location.pathname !== prefix &&
          !window.location.pathname.startsWith(prefix + '/')
        )
          return
        if (path.startsWith('/') && !path.startsWith('//') && !path.includes('..'))
          navigate('/apps/' + m.metadata.id + (path === '/' ? '' : path))
      },
    }),
    [navigate, m.metadata.id, applications],
  )
  const host: HostContext = useMemo(
    () => ({
      version: 1,
      applicationId: m.metadata.id,
      route,
      permissions: application.effectivePermissions ?? application.grants,
      theme: { mode: resolvedMode },
      styles: (m.frontend?.type === 'web-component' ? (m.frontend.styles ?? []) : []).map(
        (p) => base + p,
      ),
      navigation,
      notifications: {
        push: (message: string) =>
          request<void>('/api/v1/apps/' + m.metadata.id + '/notifications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message }),
          }).then(() => client.invalidateQueries({ queryKey: notificationKeys.all })),
      },
      events: {
        subscribe: (listener) => {
          const source = new EventSource('/api/v1/events')
          eventSources.current.add(source)
          source.onmessage = (event) => {
            try {
              listener(JSON.parse(event.data))
            } catch {
              /* ignore malformed events */
            }
          }
          return () => {
            source.close()
            eventSources.current.delete(source)
          }
        },
      },
    }),
    [
      m,
      base,
      navigation,
      route,
      application.grants,
      application.effectivePermissions,
      resolvedMode,
      client,
    ],
  )
  const latest = useRef(application)
  const context = useRef(host)
  useEffect(() => {
    latest.current = application
    context.current = host
    if (element.current) element.current.host = host
  }, [host, application])
  useEffect(() => {
    const sources = eventSources.current
    let active = true
    if (failure) return
    setLoading(true)
    const frontend = m.frontend
    if (!frontend || frontend.type !== 'web-component') {
      setLoading(false)
      return
    }
    const onError = () => setFailure('render')
    async function mountApplication() {
      try {
        if (!frontend || frontend.type !== 'web-component') return
        if (!currentInstallation(client, latest.current)) throw Error('Unconfirmed installation')
        await loadApplication(base + frontend.entry, frontend.element, application.digest)
        if (!active) return
        if (!currentInstallation(client, latest.current)) throw Error('Installation changed')
        const app = document.createElement(frontend.element) as ApplicationElement
        app.host = context.current
        app.addEventListener('usecloud:app-error', onError)
        element.current = app
        mount.current?.replaceChildren(app)
        setLoading(false)
      } catch (error) {
        if (active) {
          setFailure(error instanceof RegistrationConflict ? 'conflict' : 'load')
          setLoading(false)
        }
      }
    }
    void mountApplication()
    return () => {
      active = false
      element.current?.removeEventListener('usecloud:app-error', onError)
      element.current?.remove()
      element.current = null
      for (const source of sources) source.close()
      sources.clear()
    }
  }, [base, m.frontend, application.digest, failure, client])
  if (failure) return <ApplicationRecovery kind={failure} reopen={() => setFailure(null)} />
  if (m.frontend?.type === 'external')
    return (
      <div className="p-6">
        <a
          href={m.frontend.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline"
        >
          Open {m.metadata.name} in its own interface
        </a>
      </div>
    )
  if (!m.frontend)
    return (
      <EmptyState
        title="Background application"
        message="This application has no embedded interface. Manage its service and permissions in Settings → Apps."
      />
    )
  return (
    <div className="h-full min-h-0 min-w-0">
      {loading && <LoadingState message="Loading application..." />}
      <div ref={mount} className="h-full min-h-0 min-w-0" data-app-host={m.metadata.id} />
    </div>
  )
}
