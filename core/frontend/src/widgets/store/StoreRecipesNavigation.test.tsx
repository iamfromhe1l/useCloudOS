import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { renderPage } from '@/shared/test/render'

import { installedEntry, storeFetch } from './store.test.fixtures'
import { StoreApp } from './StoreApp'

afterEach(() => vi.unstubAllGlobals())

it('opens local recipes and restores the application search, filter and focus', async () => {
  vi.stubGlobal('fetch', storeFetch({ installed: [installedEntry('containers', 'Containers')] }))
  const user = userEvent.setup()
  renderPage(<StoreApp />)
  const search = await screen.findByRole('textbox', { name: 'Search applications' })
  await user.type(search, 'containers')
  await user.click(screen.getByRole('button', { name: 'Installed' }))
  expect(await screen.findByText('1 result for "containers"')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Recipes' }))
  expect(screen.getByRole('button', { name: 'All applications' })).toHaveFocus()
  expect(screen.getByText('No recipe selected')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Shared files and recovery' }))
  expect(screen.getByRole('group', { name: 'Files' })).toBeVisible()
  expect(screen.getByRole('group', { name: 'Backup' })).toBeVisible()
  expect(screen.getByText(/Package availability and installed status are unknown/)).toBeVisible()
  expect(screen.queryByRole('button', { name: /install/i })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'All applications' }))
  expect(screen.getByRole('textbox', { name: 'Search applications' })).toHaveValue('containers')
  expect(screen.getByRole('button', { name: 'Installed' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Recipes' })).toHaveFocus()
  expect(await screen.findByText('1 result for "containers"')).toBeVisible()
})
