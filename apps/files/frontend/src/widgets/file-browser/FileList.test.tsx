import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { type FileEntry } from '@/entities/file-entry'

import { FileList } from './FileList'

afterEach(cleanup)

it('keeps selection, folder navigation and reachable actions across layouts', () => {
  const navigate = vi.fn()
  const name = 'An intentionally long report filename.pdf'
  const entries: FileEntry[] = [
    { name, path: name, kind: 'file', size: 1024, modifiedAt: '2026-12-03T08:30:00Z' },
    {
      name: 'Projects',
      path: 'Projects',
      kind: 'directory',
      size: 0,
      modifiedAt: '2026-12-03T08:30:00Z',
    },
  ]
  const client = new QueryClient()
  function renderLayout(layout?: 'list' | 'grid') {
    return (
      <QueryClientProvider client={client}>
        <FileList
          entries={entries}
          navigate={navigate}
          writable={false}
          portal={document.body}
          layout={layout}
        />
      </QueryClientProvider>
    )
  }
  const { rerender } = render(renderLayout())
  const files = () => within(screen.getByRole('list', { name: 'Files and folders' }))
  fireEvent.click(files().getByRole('button', { name }))
  expect(files().getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true')
  rerender(renderLayout('grid'))
  expect(files().getAllByRole('listitem')).toHaveLength(2)
  expect(files().getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true')
  expect(files().getByTitle(name)).toBeInTheDocument()
  expect(files().getByRole('button', { name: 'Actions for ' + name })).toBeVisible()
  expect(navigate).not.toHaveBeenCalled()
  fireEvent.click(files().getByRole('button', { name: 'Projects' }))
  expect(navigate).toHaveBeenCalledExactlyOnceWith('Projects')
})

it('describes the active sort column and direction for assistive technology', () => {
  const entries: FileEntry[] = [
    {
      name: 'Notes.md',
      path: 'Notes.md',
      kind: 'file',
      size: 64,
      modifiedAt: '2026-12-03T08:30:00Z',
    },
  ]
  const client = new QueryClient()
  function renderWithSort(sort: string) {
    return (
      <QueryClientProvider client={client}>
        <FileList
          entries={entries}
          navigate={vi.fn()}
          writable={false}
          portal={document.body}
          sort={sort}
        />
      </QueryClientProvider>
    )
  }
  const { rerender } = render(renderWithSort('name'))
  expect(screen.getByText('Sorted by name, A to Z')).toBeInTheDocument()
  expect(screen.getByRole('list', { name: 'Files and folders' })).toHaveAttribute(
    'aria-describedby',
    expect.any(String),
  )
  rerender(renderWithSort('size'))
  expect(screen.getByText('Sorted by size, largest first')).toBeInTheDocument()
  rerender(renderWithSort('modified'))
  expect(screen.getByText('Sorted by modified, newest first')).toBeInTheDocument()
  rerender(renderWithSort('type'))
  expect(screen.getByText('Sorted by type')).toBeInTheDocument()
})
