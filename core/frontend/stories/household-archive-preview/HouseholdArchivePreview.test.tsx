import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { HouseholdArchivePreview } from './HouseholdArchivePreview'

describe('HouseholdArchivePreview', () => {
  it('shows an inbox of three fictional items without choosing automatically', () => {
    render(<HouseholdArchivePreview />)
    expect(screen.getByText(/Fictional examples only/)).toBeVisible()
    expect(screen.getByRole('radio', { name: 'With items' })).toBeChecked()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByText(/Choose an example item first/)).toBeVisible()
    expect(screen.queryByRole('radio', { name: 'Memories' })).not.toBeInTheDocument()
  })

  it('keeps all items in the inbox and clears the category when choosing another item', async () => {
    const user = userEvent.setup()
    render(<HouseholdArchivePreview />)
    await user.click(screen.getByRole('button', { name: 'Weekend picnic.jpg · Photo' }))
    expect(screen.getByRole('radio', { name: 'Memories' })).not.toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'Memories' }))
    expect(screen.getByRole('heading', { name: 'Possible place: Memories' })).toBeVisible()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    await user.click(screen.getByRole('button', { name: 'Grocery receipt.pdf · Receipt' }))
    expect(
      screen.queryByRole('heading', { name: 'Possible place: Memories' }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Purchases' }))
    expect(screen.getByRole('heading', { name: 'Possible place: Purchases' })).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('Item remains in the example inbox.')
  })

  it('clears selection when switching to the empty illustration and back', async () => {
    const user = userEvent.setup()
    render(<HouseholdArchivePreview />)
    await user.click(screen.getByRole('button', { name: 'School notice.txt · Document' }))
    await user.click(screen.getByRole('radio', { name: 'Documents' }))
    expect(screen.getByRole('heading', { name: 'Possible place: Documents' })).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'Empty inbox' }))
    expect(screen.getByText('No example items waiting')).toBeVisible()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'With items' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByText(/Choose an example item first/)).toBeVisible()
    expect(screen.queryByRole('radio', { name: 'Documents' })).not.toBeInTheDocument()
  })
})
