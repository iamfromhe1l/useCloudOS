import { screen } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { vi } from 'vitest'

import { ContainerDetailsPage } from '@/pages/container-details'
import { ContainersPage } from '@/pages/containers'
import { jsonResponse, renderPage } from '@/shared/test/render'

export const container = {
  id: 'abc123',
  name: 'jellyfin',
  image: 'jellyfin/jellyfin:latest',
  state: 'running',
  status: 'Up 2 hours',
  created_at: '2026-10-06T12:00:00Z',
}

export const exited = {
  ...container,
  id: 'def456',
  name: 'nextcloud',
  image: 'nextcloud:stable',
  state: 'exited',
  status: 'Exited (0) 5 minutes ago',
}

export const paused = {
  ...container,
  id: 'ghi789',
  name: 'postgres',
  image: 'postgres:16',
  state: 'paused',
  status: 'Up 3 days (Paused)',
}

export const all = [container, exited, paused]

export const searchBox = () =>
  screen.getByRole('textbox', { name: 'Search containers by name or image' })

export function renderApp(initialPath = '/containers') {
  return renderPage(
    <Routes>
      <Route path="/containers" element={<ContainersPage />} />
      <Route path="/containers/:id" element={<ContainerDetailsPage />} />
    </Routes>,
    initialPath,
  )
}

export function stubList(containers = all) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => jsonResponse({ containers })),
  )
}

// Stubs both the list and the single-container details endpoint so tests can
// navigate into the details view without tripping the details renderer.
export function stubListAndDetails(containers = all) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/apps/containers/containers/'))
        return jsonResponse({
          ...container,
          started_at: '2026-10-06T12:01:00Z',
          restart_count: 0,
          ports: [],
        })
      return jsonResponse({ containers })
    }),
  )
}
