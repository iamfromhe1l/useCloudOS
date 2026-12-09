import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAppContext } from '@usecloud/app-sdk/react'
import { PortalProvider } from '@usecloud/ui'
import { useEffect, useRef, useState } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'

import { ContainerDetailsPage } from '@/pages/container-details'
import { ContainersPage } from '@/pages/containers'
function ReportRoute() {
  const location = useLocation()
  const host = useAppContext()
  const navigate = useNavigate()
  const lastHostRoute = useRef(host.route)
  const relative = (location.pathname.replace(/^\/containers/, '') || '/') + location.search
  const shellPrefix = '/apps/' + host.applicationId
  useEffect(() => {
    if (lastHostRoute.current !== host.route) {
      lastHostRoute.current = host.route
      if (host.route !== relative)
        navigate('/containers' + (host.route === '/' ? '' : host.route), { replace: true })
      return
    }
    if (relative !== host.route) {
      // After a popstate-driven Back/Forward the shell URL already reflects this
      // route while the host prop may still lag; pushing again would duplicate the
      // history entry and break Forward. Only push when the shell URL differs.
      const shellUrl = shellPrefix + (relative === '/' ? '' : relative)
      if (window.location.pathname + window.location.search !== shellUrl)
        host.navigation.setRoute(relative)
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
      const target = '/containers' + (shellRoute === '/' ? '' : shellRoute)
      const current = location.pathname + location.search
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
  return (
    <PortalProvider container={portalContainer}>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/containers' + (host.route === '/' ? '' : host.route)]}>
          <ReportRoute />
          <Routes>
            <Route path="/containers" element={<ContainersPage />} />
            <Route path="/containers/:id" element={<ContainerDetailsPage />} />
            <Route path="*" element={<p role="alert">Container view not found.</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </PortalProvider>
  )
}
