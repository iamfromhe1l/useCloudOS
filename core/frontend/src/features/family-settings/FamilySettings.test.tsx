import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { FamilySettings, type FamilySettingsProps } from './FamilySettings'

afterEach(cleanup)
const props = (): FamilySettingsProps => ({
  state: { status: 'ready', accounts: [{ id: 'example', name: 'Example member', member: true }] },
  pending: false,
  onRetry: vi.fn(),
  onEnroll: vi.fn(),
  onExclude: vi.fn(),
})
it('only emits an explicit confirmed membership intent; never mutates the displayed list itself', async () => {
  const user = userEvent.setup()
  const input = props()
  render(<FamilySettings {...input} />)
  await user.click(screen.getByRole('button', { name: 'Exclude Example member' }))
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(input.onExclude).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Exclude Example member' }))
  await user.click(screen.getByRole('button', { name: 'Confirm exclusion' }))
  expect(input.onExclude).toHaveBeenCalledWith('example')
  expect(screen.getByText('Family member')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Enroll Example member' })).not.toBeInTheDocument()
})
it('never describes an unavailable list as empty and keeps pending actions disabled', async () => {
  const input = props()
  const user = userEvent.setup()
  const { rerender } = render(
    <FamilySettings {...input} state={{ status: 'error', message: 'Unavailable' }} />,
  )
  expect(screen.getByRole('alert')).toBeVisible()
  expect(screen.queryByText('No eligible accounts listed')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(input.onRetry).toHaveBeenCalledOnce()
  rerender(<FamilySettings {...input} pending />)
  expect(screen.getByRole('button', { name: 'Exclude Example member' })).toBeDisabled()
})

it.each(['Cancel', 'Confirm exclusion', 'Outside'])(
  'invalidates the decision on refresh with focus on %s',
  async (target) => {
    const input = props()
    const user = userEvent.setup()
    const view = (state: FamilySettingsProps['state']) => (
      <>
        <FamilySettings {...input} state={state} />
        <button>Outside</button>
      </>
    )
    const { rerender } = render(view(input.state))
    await user.click(screen.getByRole('button', { name: 'Exclude Example member' }))
    if (target !== 'Cancel') await user.tab()
    if (target === 'Outside') await user.tab()
    expect(screen.getByRole('button', { name: target })).toHaveFocus()
    const fallback =
      target === 'Outside'
        ? screen.getByRole('button', { name: target })
        : screen.getByRole('heading', { name: 'Family' })
    rerender(view({ status: 'loading' }))
    expect(fallback).toHaveFocus()
    rerender(view(props().state))
    expect(fallback).toHaveFocus()
    expect(input.onEnroll).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Confirm exclusion' })).not.toBeInTheDocument()
    expect(input.onExclude).not.toHaveBeenCalled()
  },
)
