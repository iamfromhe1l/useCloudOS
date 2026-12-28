import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'

import { applicationKeys } from '@/entities/application'
import { localRecipes, validateRecipe } from '@/features/catalog-recipes'

import { RecipeReadiness } from './RecipeReadiness'
import { entry, installedEntry } from './store.test.fixtures'

it('withdraws the open card when the same version changes digest and restores focus after removal', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity, retry: false } },
  })
  const key = ['platform', 'catalog']
  const result = validateRecipe(localRecipes[0]?.source)
  if ('error' in result) throw new Error(result.error)
  const files = entry('files', 'Files')
  files.manifest.metadata.version = '0.7.0'
  const installed = installedEntry('files', 'Files')
  installed.manifest.metadata.version = '0.7.0'
  client.setQueryData(key, { applications: [files], source: 'local' })
  client.setQueryData(applicationKeys.all, { applications: [installed], systemApplications: [] })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RecipeReadiness recipe={result.recipe} back={vi.fn()} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  expect(screen.getByText('Installed version 0.7.0 · matches')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Review Files in Store' }))
  expect(screen.getByText('Store catalog')).toBeVisible()
  expect(screen.queryByRole('link')).toBeNull()
  await act(async () => {
    client.setQueryData(key, {
      applications: [{ ...files, digest: 'replacement' }],
      source: 'local',
    })
  })
  expect(await screen.findByText(/Package changed or unavailable/)).toBeVisible()
  expect(screen.queryByText('Store catalog')).toBeNull()
  await act(async () => {
    client.setQueryData(key, { applications: [], source: 'local' })
  })
  await user.click(screen.getByRole('button', { name: 'Back to recipe review' }))
  expect(screen.getByRole('heading', { name: result.recipe.title })).toHaveFocus()
  expect(screen.queryByRole('button', { name: 'Review Files in Store' })).toBeNull()
})

it('shows prerequisites before dependents and flags missing installed versions', () => {
  const result = validateRecipe(localRecipes[0]?.source)
  if ('error' in result) throw new Error(result.error)
  const [first, second] = result.recipe.applications
  if (!first || !second) throw new Error('Missing test entries')
  const recipe = {
    ...result.recipe,
    applications: [{ ...second, dependencies: [first.id] }, first],
  }
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  })
  client.setQueryData(['platform', 'catalog'], { applications: [], source: 'local' })
  client.setQueryData(applicationKeys.all, { applications: [], systemApplications: [] })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RecipeReadiness recipe={recipe} back={vi.fn()} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const rows = screen.getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent(first.name)
  expect(rows[1]).toHaveTextContent(second.name)
  expect(rows[1]).toHaveTextContent(first.id + ' · Check first')
})
