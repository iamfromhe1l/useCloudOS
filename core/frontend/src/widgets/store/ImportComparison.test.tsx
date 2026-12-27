import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

import { ImportComparison } from './ImportComparison'
import { entry } from './store.test.fixtures'

it('withdraws publisher and permission evidence when the catalog loses confirmation', async () => {
  const candidate = entry('files', 'Files')
  candidate.manifest.metadata.version = '0.7.0'
  candidate.manifest.permissions = ['storage.shared.read']
  const { rerender } = render(<ImportComparison catalog={[{ ...candidate, trust: 'verified' }]} />)
  await userEvent.click(screen.getByRole('button', { name: 'Shared files and recovery' }))
  expect(screen.getByText(/Only the package signing key is trusted/)).toBeVisible()
  expect(screen.getByText(/Requested access:/)).toBeVisible()
  rerender(<ImportComparison />)
  expect(screen.getAllByText(/Catalog unconfirmed/)).toHaveLength(2)
  expect(screen.queryByText(/Requested access:/)).toBeNull()
  expect(screen.queryByText(/Only the package signing key is trusted/)).toBeNull()
  rerender(<ImportComparison catalog={[{ ...candidate, trust: 'signed' }]} />)
  expect(screen.getByText(/Publisher key not trusted/)).toBeVisible()
  expect(screen.queryByRole('button', { name: /install|grant/i })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Reset comparison' }))
  expect(screen.getByRole('textbox', { name: 'Compose image reference' })).toHaveFocus()
})
