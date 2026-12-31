import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { ConnectedFamilySpace } from './ConnectedFamilySpace'
import { receivedFolders } from './family-view-adapter'

const folder = (id: string, name: string, edit = false) => ({
  id,
  name,
  owned: false,
  capabilities: { view: true, edit, share: false, delete: false },
})
const first = folder('opaque-a', 'Café')
const second = folder('opaque-b', 'Cafe\u0301', true)
const reserved = folder('opaque-c', 'Café · 1')
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('keeps labels stable across order and reserves real names before narrowing access', () => {
  for (const rows of [
    [second, first, reserved],
    [first, reserved, second],
  ]) {
    const list = receivedFolders(rows)!
    expect(list.find((row) => row.id === first.id)).toMatchObject({
      name: 'Café · 2',
      canAdd: false,
    })
    expect(list.find((row) => row.id === second.id)).toMatchObject({
      name: 'Café · 3',
      canAdd: true,
      canShare: false,
    })
  }
})
it.each([
  first,
  { ...second, owned: true },
  { ...second, name: '' },
  ...['share', 'delete', 'view', 'edit'].map((key) => ({
    ...second,
    capabilities: {
      ...second.capabilities,
      [key]: key === 'view' ? false : key === 'edit' ? 'yes' : true,
    },
  })),
])('rejects inconsistent incoming records without a partial roster %#', (row) => {
  expect(receivedFolders([first, row])).toBeUndefined()
})

function mount() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ConnectedFamilySpace section="shared" />
    </QueryClientProvider>,
  )
}
it('filters only recipient names, opens the selected id explicitly, and hides stale names on refresh', async () => {
  const user = userEvent.setup()
  const urls: URL[] = []
  let release!: (response: Response) => void
  const pending = new Promise<Response>((resolve) => {
    release = resolve
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit) => {
      expect(init.method ?? 'GET').toBe('GET')
      const url = new URL(input, 'https://fixture.test')
      urls.push(url)
      if (url.pathname.endsWith('/entries'))
        return Response.json({ entries: [], offset: 0, total: 0, limit: 100 })
      if (urls.length === 1)
        return Response.json({
          myFolders: [folder('x', 'Private')],
          sharedWithMe: [second, first, reserved],
        })
      if (urls.length === 3) return pending
      return Response.json({ myFolders: [], sharedWithMe: [first] })
    }),
  )
  mount()
  const search = await screen.findByLabelText('Find a folder')
  await user.type(search, 'opaque')
  expect(screen.getByText('No matching folders')).toBeVisible()
  await user.keyboard('{Escape}')
  expect(search).toHaveFocus()
  await user.type(search, 'CAFE\u0301')
  await user.selectOptions(screen.getByLabelText('My access'), 'edit')
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(urls).toHaveLength(1)
  expect(screen.queryByText('Private')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Café · 3' }))
  await screen.findByText('This folder is empty')
  expect(urls[1]?.searchParams.get('folder')).toBe(second.id)
  expect(screen.queryByText('Manage sharing')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Shared with me' }))
  expect(screen.getByRole('button', { name: 'Café · 3' })).toHaveFocus()
  expect(screen.getByLabelText('My access')).toHaveValue('edit')
  await user.click(screen.getByText('Refresh folders'))
  await screen.findByText('Reading folders…')
  expect(screen.queryByText(/Café/)).toBeNull()
  release(Response.json({}, { status: 403 }))
  await user.click(await screen.findByText('Retry'))
  expect(await screen.findByLabelText('Find a folder')).toHaveValue('')
  expect(screen.getByLabelText('My access')).toHaveValue('all')
  expect(screen.queryByText('Can edit')).toBeNull()
  expect(urls).toHaveLength(4)
})

it('reserves accessible names across whitespace and canonical Unicode without rewriting spaces', () => {
  const rows = [
    folder('a', 'Фото'),
    folder('b', 'Фото'),
    folder('c', 'Фото  · 1'),
    folder('d', 'Café  2026'),
    folder('e', 'Cafe\u0301 2026'),
    folder('f', 'Cafe\u0301 2026  · 1'),
  ]
  for (const roster of [rows, [...rows].reverse()]) {
    const labels = receivedFolders(roster)!
    expect(new Set(labels.map((x) => x.name.normalize('NFC').replace(/\s+/gu, ' '))).size).toBe(
      rows.length,
    )
    expect(Object.fromEntries(labels.map((x) => [x.id, x.name]))).toEqual({
      a: 'Фото · 2',
      b: 'Фото · 3',
      c: 'Фото  · 1',
      d: 'Café  2026 · 2',
      e: 'Café 2026 · 3',
      f: 'Café 2026  · 1',
    })
  }
})

it('matches composed and spaced incoming names before filtering access, without relabelling', async () => {
  const user = userEvent.setup()
  const fetch = vi.fn(async () =>
    Response.json({
      myFolders: [],
      sharedWithMe: [
        folder('a', 'Café été'),
        folder('b', 'Café  été', true),
        folder('c', 'Café hiver'),
      ],
    }),
  )
  vi.stubGlobal('fetch', fetch)
  mount()
  const field = await screen.findByLabelText('Find a folder')
  for (const query of ['Café été', '  CAFE\u0301  e\u0301te\u0301  ']) {
    await user.clear(field)
    await user.type(field, query)
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Café été · 2' }).textContent).toContain(
      'Café  été · 2',
    )
  }
  await user.selectOptions(screen.getByLabelText('My access'), 'edit')
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'Café été · 2' })).toBeVisible()
  expect(fetch).toHaveBeenCalledTimes(1)
})
