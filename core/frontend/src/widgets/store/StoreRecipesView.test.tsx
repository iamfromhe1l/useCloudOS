import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { StoreRecipesView } from './StoreRecipesView'

it('has an explicit unavailable collection state when no local recipes are supplied', () => {
  render(<StoreRecipesView back={vi.fn()} recipes={[]} />)
  expect(screen.getByText('No local recipes')).toBeVisible()
  expect(screen.getByRole('button', { name: 'All applications' })).toHaveFocus()
})

it('renders invalid declared metadata without presenting it as a valid recipe', async () => {
  render(
    <StoreRecipesView
      back={vi.fn()}
      recipes={[{ id: 'sample', label: 'Sample collection', source: { schemaVersion: 2 } }]}
    />,
  )
  expect(screen.getByText('No recipe selected')).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Sample collection' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Recipe not available')
  expect(screen.queryByRole('button', { name: /install/i })).not.toBeInTheDocument()
})
