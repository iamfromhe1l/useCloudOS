import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

import { ProfilePreview } from './ProfilePreview'

it('pre-selects only available default entries and disables unavailable/unknown ones', () => {
  render(<ProfilePreview initialProfileId="family" />)
  expect(screen.getByRole('radio', { name: 'Family' })).toBeChecked()
  expect(screen.getByRole('switch', { name: 'Include Files' })).toBeChecked()
  expect(screen.getByRole('switch', { name: 'Include Backup' })).toBeDisabled()
  expect(screen.getByRole('switch', { name: 'Include Containers' })).toBeDisabled()
  expect(screen.getByText('Available')).toBeVisible()
  expect(screen.getByText('Unavailable')).toBeVisible()
  expect(screen.getByText('Unknown')).toBeVisible()
  expect(screen.getByText('1 of 3 suggested applications selected')).toBeVisible()
})

it('switching profiles resets the selection to that profile defaults', async () => {
  const user = userEvent.setup()
  render(<ProfilePreview initialProfileId="family" />)
  await user.click(screen.getByRole('radio', { name: 'Home Server' }))
  expect(screen.getByRole('radio', { name: 'Home Server' })).toBeChecked()
  expect(screen.getByText('Run services and protect data on your own hardware.')).toBeVisible()
  expect(screen.getByRole('switch', { name: 'Include Files' })).not.toBeChecked()
  expect(screen.getByText('0 of 3 suggested applications selected')).toBeVisible()
})

it('toggling an available entry updates the selection count', async () => {
  const user = userEvent.setup()
  render(<ProfilePreview initialProfileId="family" />)
  await user.click(screen.getByRole('switch', { name: 'Include Files' }))
  expect(screen.getByRole('switch', { name: 'Include Files' })).not.toBeChecked()
  expect(screen.getByText('0 of 3 suggested applications selected')).toBeVisible()
})

it('offers no install, apply or removal controls', () => {
  render(<ProfilePreview />)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  expect(screen.getByText(/Nothing is installed, applied or removed/)).toBeVisible()
})

it('Store mode starts unselected and shows only curated recommendations, never fixture availability', async () => {
  const user = userEvent.setup()
  render(<ProfilePreview mode="store" />)
  expect(screen.getByText('Choose a setup profile')).toBeVisible()
  expect(screen.getByRole('radio', { name: 'Family' })).not.toBeChecked()
  expect(screen.getByRole('radio', { name: 'Home Server' })).not.toBeChecked()
  expect(screen.queryByRole('group', { name: 'Files' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Family' }))
  expect(screen.getByRole('group', { name: 'Files' })).toBeVisible()
  expect(screen.getByText(/Start with Files for household documents/)).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent('Family · 3 suggested applications')
  expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  expect(screen.queryByText('Available', { exact: true })).not.toBeInTheDocument()
  expect(screen.queryByText('Unavailable', { exact: true })).not.toBeInTheDocument()
  expect(screen.queryByText('Unknown', { exact: true })).not.toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Home Server' }))
  expect(screen.getByText(/Consider Containers if you manage existing containers/)).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent('Home Server · 3 suggested applications')
  expect(screen.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual([
    'Containers',
    'Files',
    'Backup',
  ])
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
