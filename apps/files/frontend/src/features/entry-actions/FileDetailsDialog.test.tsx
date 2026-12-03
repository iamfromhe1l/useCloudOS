import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { FileDetailsDialog } from './FileDetailsDialog'

afterEach(cleanup)

it('shows existing file metadata and treats names and paths as text', () => {
  const name = '<report>.txt'
  const view = render(
    <FileDetailsDialog
      entry={{
        name,
        path: 'Projects/' + name,
        size: 1024,
        kind: 'file',
        modifiedAt: '2026-12-03T08:30:00Z',
      }}
      open
      portal={document.body}
      onClose={vi.fn()}
      returnFocus={vi.fn()}
    />,
  )
  const dialog = within(screen.getByRole('dialog', { name: 'Entry details' }))
  expect(dialog.getByText(name)).toBeVisible()
  expect(dialog.getByText('Projects/' + name)).toBeVisible()
  expect(dialog.getByText('1 KiB')).toBeVisible()
  expect(document.querySelector('report')).toBeNull()
  expect(document.querySelector('time')).toHaveAttribute('datetime', '2026-12-03T08:30:00.000Z')
  view.unmount()
})

it('does not imply a symbolic link was resolved or a size or date exists', () => {
  render(
    <FileDetailsDialog
      entry={{
        name: 'Shortcut',
        path: 'Projects/Shortcut',
        size: 8192,
        kind: 'symlink',
        modifiedAt: 'invalid',
      }}
      open
      portal={document.body}
      onClose={vi.fn()}
      returnFocus={vi.fn()}
    />,
  )
  expect(screen.getByText('Symbolic link')).toBeVisible()
  expect(screen.getByText('Not applicable')).toBeVisible()
  expect(screen.getByText('Unavailable')).toBeVisible()
  expect(document.querySelector('time')).toBeNull()
})
