import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAppContext } from '@usecloud/app-sdk/react'
import { PortalProvider } from '@usecloud/ui'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'

import { usePortReadScope } from '@/entities/container'
import { ContainerDetailsPage } from '@/pages/container-details'
import { ContainersPage } from '@/pages/containers'
import { LoadingState } from '@/shared/ui'

const ComposePreviewPage = lazy(() =>
  import('@/pages/compose-preview').then(({ ComposePreviewPage }) => ({
    default: ComposePreviewPage,
  })),
)
function ReportRoute() {
  const location = useLocation()
  const host = useAppContext()
  const navigate = useNavigate()
  const lastHostRoute = useRef(host.route)
  const popstateRoute = useRef<string | null>(null)
  const pendingReports = useRef<string[]>([])
  const relative = (location.pathname.replace(/^\/containers/, '') || '/') + location.search
  const shellPrefix = '/apps/' + host.applicationId
  useEffect(() => {
    // A browser history traversal is authoritative while the memory router
    // and the host context catch up. An intermediate render of the old route
    // must not send it back to the host or undo the traversal.
    const traversedRoute = popstateRoute.current
    if (traversedRoute !== null) {
      if (relative !== traversedRoute) {
        navigate('/containers' + (traversedRoute === '/' ? '' : traversedRoute), {
          replace: true,
        })
      } else if (host.route === traversedRoute) {
        lastHostRoute.current = host.route
        popstateRoute.current = null
      }
      return
    }
    if (lastHostRoute.current !== host.route) {
      lastHostRoute.current = host.route
      const acknowledged = pendingReports.current.lastIndexOf(host.route)
      if (acknowledged >= 0) {
        // The shell is acknowledging an earlier app-originated change, not
        // asking the app to undo a newer search or filter selection.
        pendingReports.current.splice(0, acknowledged + 1)
      } else {
        pendingReports.current = []
        if (host.route !== relative)
          navigate('/containers' + (host.route === '/' ? '' : host.route), { replace: true })
        return
      }
    }
    if (relative !== host.route || pendingReports.current.length > 0) {
      // After a popstate-driven Back/Forward the shell URL already reflects this
      // route while the host prop may still lag; pushing again would duplicate the
      // history entry and break Forward. Only push when the shell URL differs.
      const shellUrl = shellPrefix + (relative === '/' ? '' : relative)
      if (
        window.location.pathname + window.location.search !== shellUrl &&
        pendingReports.current.at(-1) !== relative
      ) {
        pendingReports.current.push(relative)
        host.navigation.setRoute(relative)
      }
    }
  }, [relative, host.route, host.navigation, navigate, shellPrefix])

  // Browser Back/Forward change window.location synchronously, but the host route
  // prop can lag behind under load, leaving the internal router on the old view.
  // React to popstate directly from the shell URL so Back/Forward always drive the
  // internal router. The prefix is derived from the host so the app never hardcodes
  // its mount path.
  useEffect(() => {
    const onPopState = () => {
      const { pathname, search } = window.location
      if (!pathname.startsWith(shellPrefix)) return
      const shellRoute = (pathname.slice(shellPrefix.length) || '/') + search
      pendingReports.current = []
      const target = '/containers' + (shellRoute === '/' ? '' : shellRoute)
      const current = location.pathname + location.search
      if (target === current && lastHostRoute.current === shellRoute) {
        popstateRoute.current = null
        return
      }
      popstateRoute.current = shellRoute
      if (target !== current) navigate(target, { replace: true })
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [shellPrefix, location.pathname, location.search, navigate])
  return null
}
export function ContainersApplication({ portalContainer }: { portalContainer: HTMLElement }) {
  const host = useAppContext()
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 5000 } } }),
  )
  usePortReadScope(client, host.permissions.includes('docker.read'))
  return (
    <PortalProvider container={portalContainer}>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/containers' + (host.route === '/' ? '' : host.route)]}>
          <ReportRoute />
          <Routes>
            <Route
              path="/containers"
              element={<ContainersPage canRead={host.permissions.includes('docker.read')} />}
            />
            <Route
              path="/containers/compose-preview"
              element={
                <Suspense fallback={<LoadingState />}>
                  <ComposePreviewPage />
                </Suspense>
              }
            />
            <Route path="/containers/:id" element={<ContainerDetailsPage />} />
            <Route path="*" element={<p role="alert">Container view not found.</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </PortalProvider>
  )
}
