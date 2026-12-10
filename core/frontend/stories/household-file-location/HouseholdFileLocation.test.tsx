import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { HouseholdFileLocation } from './HouseholdFileLocation'

describe('Household file location preview', () => {
  it('renders an explicitly fictional recorded location and historical copy', () => {
    render(<HouseholdFileLocation />)
    expect(screen.getByText(/Fictional examples only/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Family calendar.pdf' })).toBeInTheDocument()
    expect(screen.getByText('Shared storage / Household / Planning')).toBeInTheDocument()
    expect(screen.getByText('Example copy recorded')).toBeInTheDocument()
    expect(screen.getByText(/does not confirm that the copy is current/)).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('switches fixed examples without inferring backup or current file location', async () => {
    render(<HouseholdFileLocation />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('radio', { name: 'Recipes' }))
    expect(screen.getByRole('heading', { name: 'Weekend recipe notes.txt' })).toBeInTheDocument()
    expect(screen.getByText('Backup status unknown')).toBeInTheDocument()
    expect(screen.getByText(/does not mean no backup exists/)).toBeInTheDocument()
    expect(screen.queryByText('Example copy recorded')).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Timetable' }))
    expect(screen.getByText('Location unknown')).toBeInTheDocument()
    expect(screen.getByText(/does not mean the document is missing/)).toBeInTheDocument()
    expect(screen.getByText('Example copy recorded')).toBeInTheDocument()
    expect(screen.queryByText('Shared storage / Household / Recipes')).not.toBeInTheDocument()
  })
})
