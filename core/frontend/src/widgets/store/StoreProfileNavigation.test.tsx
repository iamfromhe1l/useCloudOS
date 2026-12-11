import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { renderPage } from '@/shared/test/render'

import { counter, installedEntry, storeFetch } from './store.test.fixtures'
import { StoreApp } from './StoreApp'

afterEach(() => vi.unstubAllGlobals())

it('opens local profiles and restores the query, filter and focus without applying a profile', async () => {
  vi.stubGlobal('fetch', storeFetch({ installed: [installedEntry('containers', 'Containers')] }))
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
  expect(screen.getByRole('group', { name: 'Files' })).toBeVisible()
  await user.click(back)
  const profiles = screen.getByRole('button', { name: 'Setup profiles' })
  expect(profiles).toHaveFocus()
  expect(screen.getByRole('textbox', { name: 'Search applications' })).toHaveValue('containers')
  expect(screen.getByRole('button', { name: 'Installed' })).toHaveAttribute('aria-pressed', 'true')
  expect(counter()).toHaveTextContent('1 result for "containers"')
  await user.click(profiles)
  expect(screen.getByText('Choose a setup profile')).toBeVisible()
})

it('allows browsing a local profile with a confirmed empty catalog without claiming availability', async () => {
  vi.stubGlobal('fetch', storeFetch({ catalog: [], installed: [] }))
  const user = userEvent.setup()
  renderPage(<StoreApp />)
  expect(await screen.findByText('Local catalog is empty')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Setup profiles' }))
  await user.click(screen.getByRole('radio', { name: 'Home Server' }))
  expect(screen.getByRole('group', { name: 'Containers' })).toBeVisible()
  expect(screen.getByText(/Package availability and installed status are unknown/)).toBeVisible()
  expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'All applications' }))
  expect(screen.getByText('Local catalog is empty')).toBeVisible()
})
