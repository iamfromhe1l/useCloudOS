import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'

import { ApplicationRecovery } from './ApplicationRecovery'
import { loadApplication, RegistrationConflict } from './load-application'

afterEach(() => vi.unstubAllGlobals())

it('cannot treat a cached session without an active session reader as confirmation', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['session'], { id: 'fixture', role: 'admin' })
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const reopen = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ApplicationRecovery kind="render" reopen={reopen} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText(/Could not confirm access/)).toBeVisible()
  expect(fetch).not.toHaveBeenCalled()
  expect(reopen).not.toHaveBeenCalled()
})

it('does not adopt a preexisting element without a matching completed host registration', async () => {
  const name = 'usecloud-unowned-fixture'
  customElements.define(name, class extends HTMLElement {})
  await expect(
    loadApplication('/app-assets/fixture/1.0.0/frontend/index.js', name, 'fixture'),
  ).rejects.toBeInstanceOf(RegistrationConflict)
})
