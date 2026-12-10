import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, useNavigate } from 'react-router-dom'

export function renderPage(element: ReactElement, initialPath = '/') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>{element}</MemoryRouter>
    </QueryClientProvider>,
  )
}

// Renders the page and exposes the router navigate so tests can emulate
// browser Back/Forward (navigate(-1)) and deep links. The navigate function is
// captured through a child rendered inside the router tree.
export function renderPageWithNavigate(element: ReactElement, initialPath = '/') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  })
  const holder: { navigate?: ReturnType<typeof useNavigate> } = {}
  function CaptureNavigate() {
    holder.navigate = useNavigate()
    return null
  }
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <CaptureNavigate />
        {element}
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { ...result, getNavigate: () => holder.navigate! }
}

export function jsonResponse(value: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(value), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}
