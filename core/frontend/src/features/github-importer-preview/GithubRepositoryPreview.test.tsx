import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

import { GithubRepositoryPreview } from './GithubRepositoryPreview'

it('previews supplied metadata, invalidates on edit and clears the local form', async () => {
  const user = userEvent.setup()
  render(
    <GithubRepositoryPreview
      fixtures={[
        {
          repository: 'example-owner/example-project',
          name: 'Example Project',
          reference: 'main',
          version: null,
          description: null,
          packages: [],
          composeServices: null,
        },
      ]}
    />,
  )
  const input = screen.getByRole('textbox', { name: 'Repository link' })
  const preview = screen.getByRole('button', { name: 'Preview' })
  expect(preview).toBeDisabled()
  await user.type(input, 'example-owner/example-project{Enter}')
  expect(screen.getByRole('heading', { name: 'Example Project' })).toBeVisible()
  expect(screen.getByText('None declared')).toBeVisible()
  expect(screen.getByText('Description not supplied')).toBeVisible()
  expect(screen.getAllByText('Not supplied')).toHaveLength(2)
  await user.clear(input)
  expect(screen.queryByRole('heading', { name: 'Example Project' })).not.toBeInTheDocument()
  await user.type(input, 'example-owner/another-project{Enter}')
  expect(screen.getByText('Local metadata unavailable')).toBeVisible()
  await user.clear(input)
  await user.type(input, 'example-owner{Enter}')
  expect(screen.getByRole('alert')).toHaveTextContent('Invalid repository reference')
  await user.click(screen.getByRole('button', { name: 'Clear' }))
  expect(input).toHaveValue('')
  expect(input).toHaveFocus()
  expect(screen.getByText('No repository preview')).toBeVisible()
})
