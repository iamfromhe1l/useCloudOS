import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { FamilySpace, type FamilySpaceProps } from './FamilySpace'

afterEach(cleanup)
const folder = {
  id: 'a',
  name: 'Example folder',
  canAdd: true,
  canShare: true,
  access: 'owner' as const,
}
const example = { id: 'member', name: 'Example member' }
function props(): FamilySpaceProps {
  return {
    section: 'mine',
    folders: { status: 'ready', value: [folder] },
    selected: {
      folder,
      path: '',
      entries: { status: 'ready', value: [] },
      sharing: {
        status: 'ready',
        value: { members: [example], shares: [{ ...example, access: 'view' }] },
      },
    },
    canCreatePersonal: true,
    contentChange: { status: 'idle' },
    onCreatePersonal: vi.fn(),
    onCreateDirectory: vi.fn(),
    onUpload: vi.fn(),
    onOpenDirectory: vi.fn(),
    onUp: vi.fn(),
    onOpenDocument: vi.fn(),
    onDownload: vi.fn(),
    changePending: false,
    onBack: vi.fn(),
    onSectionChange: vi.fn(),
    onOpen: vi.fn(),
    onRetryFolders: vi.fn(),
    onRetryEntries: vi.fn(),
    onRetrySharing: vi.fn(),
    onSaveSharing: vi.fn(),
    onRemoveSharing: vi.fn(),
  }
}

it('emits a choice only after explicit member and access selection; never changes confirmed data itself', async () => {
  const user = userEvent.setup()
  const input = props()
  render(<FamilySpace {...input} />)
  await user.click(screen.getByRole('button', { name: 'Manage sharing' }))
  const panel = screen.getByRole('region', { name: 'Folder sharing' })
  const save = within(panel).getByRole('button', { name: 'Save choice' })
  expect(save).toBeDisabled()
  await user.selectOptions(within(panel).getByRole('combobox'), example.id)
  await user.click(within(panel).getByRole('radio', { name: 'Edit' }))
  await user.click(save)
  expect(input.onSaveSharing).toHaveBeenCalledWith(example.id, 'edit')
  expect(within(panel).getByText('Can view')).toBeVisible()
  expect(within(panel).queryByText('Can edit')).not.toBeInTheDocument()
  await user.click(within(panel).getByRole('button', { name: 'Remove access for Example member' }))
  await user.click(within(panel).getByRole('button', { name: 'Cancel' }))
  expect(input.onRemoveSharing).not.toHaveBeenCalled()
  await user.click(within(panel).getByRole('button', { name: 'Remove access for Example member' }))
  await user.click(within(panel).getByRole('button', { name: 'Confirm removal' }))
  expect(input.onRemoveSharing).toHaveBeenCalledWith(example.id)
  expect(within(panel).getByText('Can view')).toBeVisible()
})

it('renders only the confirmed recipient view and does not offer sharing controls', () => {
  const input = props()
  const selected = input.selected!
  render(
    <FamilySpace
      {...input}
      section="shared"
      selected={{
        ...selected,
        folder: { ...folder, access: 'view', canAdd: false, canShare: false },
        sharing: undefined,
      }}
    />,
  )
  expect(screen.getByText('View only')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Manage sharing' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Save choice' })).not.toBeInTheDocument()
})

it('distinguishes folder failure from a confirmed empty list and emits retry intent', async () => {
  const input = props()
  const user = userEvent.setup()
  const { rerender } = render(
    <FamilySpace
      {...input}
      selected={undefined}
      folders={{ status: 'error', message: 'Try again' }}
    />,
  )
  expect(screen.getByRole('alert')).toBeVisible()
  expect(screen.queryByText('No personal folders yet')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(input.onRetryFolders).toHaveBeenCalledOnce()
  rerender(<FamilySpace {...input} selected={undefined} folders={{ status: 'ready', value: [] }} />)
  expect(screen.getByText('No personal folders yet')).toBeVisible()
})

it('does not treat an unavailable sharing list as empty or present editable choices while waiting', async () => {
  const input = props()
  const selected = input.selected!
  const user = userEvent.setup()
  const { rerender } = render(
    <FamilySpace {...input} selected={{ ...selected, sharing: { status: 'loading' } }} />,
  )
  await user.click(screen.getByRole('button', { name: 'Manage sharing' }))
  expect(screen.getByRole('status')).toHaveTextContent('Reading sharing information')
  expect(screen.queryByRole('button', { name: 'Save choice' })).not.toBeInTheDocument()
  rerender(
    <FamilySpace
      {...input}
      selected={{ ...selected, sharing: { status: 'error', message: 'Unavailable' } }}
    />,
  )
  expect(screen.getByRole('alert')).toHaveTextContent('Sharing information unavailable')
  expect(screen.queryByText('No members selected')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(input.onRetrySharing).toHaveBeenCalledOnce()
  rerender(<FamilySpace {...input} changePending />)
  expect(screen.getByRole('status')).toHaveTextContent('Waiting for sharing confirmation')
  expect(screen.getByRole('button', { name: 'Change access for Example member' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Remove access for Example member' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Save choice' })).toBeDisabled()
})
