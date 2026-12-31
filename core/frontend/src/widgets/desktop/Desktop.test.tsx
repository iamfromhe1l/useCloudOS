import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'

import { applicationKeys } from '@/entities/application'
import { jsonResponse } from '@/shared/test/render'

import { DesktopApplications } from './Desktop'

afterEach(() => vi.unstubAllGlobals())

function setup(count = 9, extra: string[] = []) {
  const applications = Array.from({ length: count + 1 }, (_, index) => ({
    manifest: {
      metadata: {
        id: 'service-' + index,
        name: ['Hidden', 'Café', 'Cafe\u0301', 'Тест', 'Straße', ...extra][index] ?? 'App ' + index,
      },
      navigation: { desktop: index > 0, icon: 'apps', colorRole: 'primary' },
    },
  }))
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  })
  client.setQueryData(['session'], { id: 'first', role: 'admin' })
  const response = { applications, systemApplications: [] }
  const fetch = vi.fn(() => jsonResponse(response))
  vi.stubGlobal('fetch', fetch)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DesktopApplications />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return {
    client,
    fetch,
    refetch: () =>
      act(async () => {
        await client.invalidateQueries({ queryKey: applicationKeys.all })
      }),
  }
}

it('keeps small launchers direct and excludes hidden apps', async () => {
  setup(8)
  await screen.findByText('Тест')
  expect(screen.queryByRole('searchbox')).toBeNull()
  expect(screen.queryByText('Hidden')).toBeNull()
})

it('matches local names and IDs without ambiguity, writes or another read', async () => {
  const { fetch } = setup()
  const field = await screen.findByRole('searchbox')
  const nav = within(screen.getByRole('navigation'))
  const filter = (value: string) => fireEvent.change(field, { target: { value } })
  filter(' CAFÉ ')
  expect(nav.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
    '/apps/service-1',
    '/apps/service-2',
  ])
  expect(nav.getByText(/service-2/)).toBeVisible()
  filter('service-1')
  expect(nav.getAllByRole('link')).toHaveLength(1)
  filter('тЕсТ')
  expect(nav.getByText('Тест')).toBeVisible()
  filter('STRASSE')
  expect(nav.getByText('Straße')).toBeVisible()
  filter('Hidden')
  expect(screen.getByText('No matching apps')).toBeVisible()
  expect(fetch).toHaveBeenCalledOnce()
})

it.each([401, 403, 503])('resets search on registry error %i', async (status) => {
  const { fetch, refetch } = setup()
  fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'private' } })
  fetch.mockImplementationOnce(() => jsonResponse({ error: {} }, status))
  await refetch()
  await screen.findByRole('button', { name: 'Retry apps' })
  expect(screen.queryByRole('searchbox')).toBeNull()
  expect(screen.queryByText('Тест') !== null).toBe(status === 503)
  await refetch()
  expect(await screen.findByRole('searchbox')).toHaveValue('')
})

it('forgets the term on account, role or session loss without fetching', async () => {
  const { client, fetch } = setup()
  for (const actor of [{ id: 'first', role: 'user' }, { id: 'second', role: 'user' }, null]) {
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'private' } })
    act(() => {
      client.setQueryData(['session'], actor)
    })
    if (actor) expect(screen.getByRole('searchbox')).toHaveValue('')
    else expect(screen.queryByRole('searchbox')).toBeNull()
  }
  expect(fetch).toHaveBeenCalledOnce()
})

it('reserves original labels before assigning IDs, even when filtering and normalizing Unicode', async () => {
  setup(9, [
    'Photos',
    'Photos',
    'Photos · service-5',
    'CAFÉ  · service-1',
    'Photos · ID: service-5',
  ])
  const field = await screen.findByRole('searchbox')
  const nav = within(screen.getByRole('navigation'))
  const labels = nav
    .getAllByRole('link')
    .map((link) => link.textContent!.normalize('NFC').toUpperCase().replace(/\s+/g, ' '))
  expect(new Set(labels).size).toBe(labels.length)
  expect(nav.getByRole('link', { name: 'Photos · service-5' })).toHaveAttribute(
    'href',
    '/apps/service-7',
  )
  fireEvent.change(field, { target: { value: 'service-5' } })
  expect(nav.getByRole('link', { name: 'Photos · ID 2: service-5' })).toHaveAttribute(
    'href',
    '/apps/service-5',
  )
  expect(nav.getByRole('link', { name: 'Photos · service-5' })).toHaveAttribute(
    'href',
    '/apps/service-7',
  )
})

it('matches the same visible names across whitespace and Unicode without changing identity', async () => {
  setup(9, ['Cafe\u0301  été', 'Café été', 'Café été · service-5'])
  const field = await screen.findByRole('searchbox')
  const nav = within(screen.getByRole('navigation'))
  for (const value of ['Café été', '  Cafe\u0301   e\u0301te\u0301  ']) {
    fireEvent.change(field, { target: { value } })
    expect(nav.getAllByRole('link')).toHaveLength(3)
    const original = nav.getByRole('link', { name: 'Cafe\u0301 été · ID: service-5' })
    expect(original.textContent).toBe('Cafe\u0301  été · ID: service-5')
    expect(original).toHaveAttribute('href', '/apps/service-5')
    expect(nav.getByRole('link', { name: 'Café été · service-6' })).toHaveAttribute(
      'href',
      '/apps/service-6',
    )
    expect(nav.getByRole('link', { name: 'Café été · service-5' })).toHaveAttribute(
      'href',
      '/apps/service-7',
    )
  }
  fireEvent.change(field, { target: { value: 'service-6' } })
  expect(nav.getAllByRole('link')).toHaveLength(1)
  expect(nav.getByRole('link')).toHaveAttribute('href', '/apps/service-6')
})
