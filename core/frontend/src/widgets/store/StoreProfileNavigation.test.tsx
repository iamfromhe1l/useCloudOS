import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { counter, entry, installedEntry, storeFetch } from './store.test.fixtures'
import { StoreApp } from './StoreApp'

afterEach(() => vi.unstubAllGlobals())

const catalog = [
  { ...entry('files', 'Files'), sizeBytes: 4096, digest: 'a'.repeat(64) },
  { ...entry('containers', 'Containers'), sizeBytes: 4096, digest: 'b'.repeat(64) },
]
const installed = (id: string, name: string) => ({
  ...installedEntry(id, name),
  digest: (id === 'files' ? 'a' : 'b').repeat(64),
  updateSnapshot: 'd'.repeat(64),
})

it('keeps optional choices, ordinary package navigation, search, filter and focus', async () => {
  vi.stubGlobal(
    'fetch',
    storeFetch({ catalog, installed: [installed('containers', 'Containers')] }),
  )
  const user = userEvent.setup()
  renderPage(<StoreApp />)
  await screen.findByText('2 apps')
  const search = screen.getByRole('textbox', { name: 'Search applications' })
  await user.type(search, 'containers')
  await user.click(screen.getByRole('button', { name: 'Installed' }))
  expect(counter()).toHaveTextContent('1 result for "containers"')
  await user.click(screen.getByRole('button', { name: 'Setup profiles' }))
  const back = screen.getByRole('button', { name: 'All applications' })
  expect(back).toHaveFocus()
  expect(screen.getByText('Choose a setup profile')).toBeVisible()
  await user.click(screen.getByRole('radio', { name: 'Family' }))
  const include = (name: string) => screen.getByRole('switch', { name: 'Include ' + name })
  expect(include('Files')).not.toBeChecked()
  await user.click(screen.getByRole('button', { name: 'Review plan' }))
  expect(screen.getByText('No apps selected')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Edit choices' }))
  await user.click(include('Files'))
  await user.click(include('Containers'))
  await user.click(screen.getByRole('button', { name: 'Review plan' }))
  expect(await screen.findByText('1 of 2 installed · 1 not installed')).toBeVisible()
  expect(screen.queryByRole('group', { name: 'Backup' })).not.toBeInTheDocument()
  const files = screen.getByRole('button', { name: 'Review Files in Store' })
  await user.click(files)
  expect(screen.getByText('Requested access')).toBeVisible()
  const returnToPlan = screen.getByRole('button', { name: 'Back to setup plan' })
  expect(returnToPlan).toHaveFocus()
  await user.click(returnToPlan)
  expect(await screen.findByRole('button', { name: 'Review Files in Store' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'All applications' }))
  const profiles = screen.getByRole('button', { name: 'Setup profiles' })
  expect(profiles).toHaveFocus()
  expect(screen.getByRole('textbox', { name: 'Search applications' })).toHaveValue('containers')
  expect(screen.getByRole('button', { name: 'Installed' })).toHaveAttribute('aria-pressed', 'true')
  expect(counter()).toHaveTextContent('1 result for "containers"')
  await user.click(profiles)
  expect(screen.getByText('Review your setup plan')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Edit choices' }))
  expect(include('Files')).toBeChecked()
  await user.click(screen.getByRole('radio', { name: 'Home Server' }))
  expect(include('Files')).not.toBeChecked()
})

it('distinguishes confirmed empty catalog from unavailable registry and recovers via read-only refresh', async () => {
  let registryAvailable = false
  let installed = false
  const fetch = vi.fn((input: RequestInfo | URL) => {
    if (String(input).endsWith('/api/v1/catalog'))
      return jsonResponse({ applications: [], source: 'local' })
    if (String(input).endsWith('/api/v1/apps'))
      return registryAvailable
        ? jsonResponse({
            applications: installed
              ? [
                  {
                    ...installedEntry('backup', 'Backup'),
                    digest: 'c'.repeat(64),
                    updateSnapshot: 'b'.repeat(64),
                  },
                ]
              : [],
            systemApplications: [],
          })
        : jsonResponse({ error: { message: 'unavailable' } }, 503)
    throw new Error('Unexpected request')
  })
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  renderPage(<StoreApp />)
  expect(await screen.findByText('Local catalog is empty')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Setup profiles' }))
  await user.click(screen.getByRole('radio', { name: 'Home Server' }))
  await user.click(screen.getByRole('switch', { name: 'Include Backup' }))
  await user.click(screen.getByRole('button', { name: 'Review plan' }))
  const backup = screen.getByRole('group', { name: 'Backup' })
  expect(within(backup).getByText('Installed status unknown')).toBeVisible()
  expect(within(backup).getByText('Not offered in the current catalog.')).toBeVisible()
  expect(within(backup).queryByRole('button')).not.toBeInTheDocument()
  registryAvailable = true
  installed = true
  await user.click(screen.getByRole('button', { name: 'Refresh installed apps' }))
  expect(await within(backup).findByText('Installed', { exact: true })).toBeVisible()
  expect(screen.getByText('1 of 1 installed · 0 not installed')).toBeVisible()
})

it('does not offer a package when catalog status is unknown', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) =>
      String(input).endsWith('/api/v1/catalog')
        ? jsonResponse({ error: { message: 'unavailable' } }, 503)
        : jsonResponse({ applications: [], systemApplications: [] }),
    ),
  )
  const user = userEvent.setup()
  renderPage(<StoreApp />)
  await screen.findByText('Catalog unavailable. Installed applications remain usable.')
  await user.click(screen.getByRole('button', { name: 'Setup profiles' }))
  await user.click(screen.getByRole('radio', { name: 'Family' }))
  await user.click(screen.getByRole('switch', { name: 'Include Files' }))
  await user.click(screen.getByRole('button', { name: 'Review plan' }))
  const files = screen.getByRole('group', { name: 'Files' })
  expect(within(files).getByText('Catalog availability unknown.')).toBeVisible()
  expect(within(files).queryByRole('button')).not.toBeInTheDocument()
  expect(within(files).getByText('Not installed')).toBeVisible()
})

it('waits for a fresh registry before resuming and never submits from the plan', async () => {
  let hold = false
  let finish!: (response: Response) => void
  const pending = new Promise<Response>((resolve) => {
    finish = resolve
  })
  const initial = storeFetch({ catalog })
  const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    expect(init?.method ?? 'GET').toBe('GET')
    return hold && String(input).endsWith('/api/v1/apps') ? pending : initial(input)
  })
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  renderPage(<StoreApp />)
  await user.click(await screen.findByRole('button', { name: 'Plan my setup' }))
  await user.click(screen.getByRole('radio', { name: 'Family' }))
  await user.click(screen.getByRole('switch', { name: 'Include Files' }))
  await user.click(screen.getByRole('button', { name: 'Review plan' }))
  expect(await screen.findByText('Next up · Files')).toBeVisible()
  hold = true
  await user.click(screen.getByRole('button', { name: 'Refresh installed apps' }))
  expect(await screen.findByText('Checking apps…')).toBeVisible()
  const review = screen.getByRole('button', { name: 'Review Files in Store' })
  expect(review).toHaveAttribute('aria-disabled', 'true')
  await user.click(review)
  expect(screen.queryByText('Requested access')).toBeNull()
  finish(
    await jsonResponse({
      systemApplications: [],
      applications: [installed('files', 'Files')],
    }),
  )
  expect(await screen.findByText('1 of 1 installed · 0 not installed')).toBeVisible()
  expect(screen.queryByText('Next up · Files')).toBeNull()
})

it('discards review actions when a refreshed offer loses its manifest identity', async () => {
  const valid = storeFetch({ catalog })
  let broken = false
  vi.stubGlobal('fetch', (input: RequestInfo | URL) =>
    broken && String(input).endsWith('/api/v1/catalog')
      ? jsonResponse({ applications: [null, {}], source: 'local' })
      : valid(input),
  )
  const user = userEvent.setup()
  renderPage(<StoreApp />)
  await user.click(await screen.findByRole('button', { name: 'Plan my setup' }))
  await user.click(screen.getByRole('radio', { name: 'Family' }))
  await user.click(screen.getByRole('switch', { name: 'Include Files' }))
  await user.click(screen.getByRole('button', { name: 'Review plan' }))
  expect(await screen.findByText('Next up · Files')).toBeVisible()
  broken = true
  await user.click(screen.getByRole('button', { name: 'Refresh catalog' }))
  expect(await screen.findByText('Check app status')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Review Files in Store' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'All applications' }))
  expect(
    await screen.findByText('Catalog unavailable. Installed applications remain usable.'),
  ).toBeVisible()
  expect(screen.queryByText('Local catalog is empty')).toBeNull()
})
