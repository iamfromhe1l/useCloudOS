import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { HouseholdMemberPreview } from './HouseholdMemberPreview'

describe('HouseholdMemberPreview', () => {
  it('shows the fictional home by default, without operational actions', () => {
    render(<HouseholdMemberPreview />)
    expect(screen.getByText(/Fictional illustrations only/)).toBeVisible()
    expect(screen.getByRole('radio', { name: 'Home example' })).toBeChecked()
    expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible()
    expect(screen.getByText(/not an app launcher/)).toBeVisible()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('switches between fictional populated and empty folder examples without implying real state', async () => {
    const user = userEvent.setup()
    render(<HouseholdMemberPreview />)
    await user.click(screen.getByRole('radio', { name: 'Shared files' }))
    expect(screen.getByRole('list', { name: 'Fictional folder contents' })).toBeVisible()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByText('Weekend shopping list.txt')).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('Showing Shared files.')
    await user.click(screen.getByRole('radio', { name: 'Empty folder' }))
    expect(screen.getByRole('heading', { name: 'No example files in this folder' })).toBeVisible()
    expect(screen.getByText(/does not tell us whether any real files exist/)).toBeVisible()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Home example' }))
    expect(screen.getByRole('heading', { name: 'Home' })).toBeVisible()
    expect(screen.queryByText('Weekend shopping list.txt')).not.toBeInTheDocument()
  })
})
