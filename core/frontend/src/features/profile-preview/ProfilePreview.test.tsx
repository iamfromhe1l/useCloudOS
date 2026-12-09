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
