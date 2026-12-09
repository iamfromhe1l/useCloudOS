import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'

import { RecipePreview } from './RecipePreview'

it('shows proposed metadata without granting access or offering installation', () => {
  const source = {
    schemaVersion: 1,
    title: 'Example',
    description: 'Local fixture',
    applications: [
      {
        id: 'sample',
        name: 'Sample',
        version: '1.0.0',
        upstream: 'Example project',
        dependencies: [],
        requirements: ['Local storage'],
      },
    ],
  }
  const { rerender } = render(<RecipePreview source={source} />)
  const app = within(screen.getByRole('group', { name: 'Sample' }))
  expect(app.getByText('sample · 1.0.0')).toBeVisible()
  expect(app.getByText('Example project')).toBeVisible()
  expect(app.getByText('None declared')).toBeVisible()
  expect(app.getByText('Local storage')).toBeVisible()
  expect(
    screen.getByText(/Publisher trust, compatibility and availability have not been verified/),
  ).toBeVisible()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  rerender(<RecipePreview source={{ ...source, schemaVersion: 2 }} />)
  expect(screen.getByRole('alert')).toHaveTextContent('Recipe not available')
  expect(screen.queryByRole('group', { name: 'Sample' })).not.toBeInTheDocument()
  rerender(<RecipePreview source={null} />)
  expect(screen.getByText('No recipe selected')).toBeVisible()
})
