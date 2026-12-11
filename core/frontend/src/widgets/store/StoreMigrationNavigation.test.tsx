import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { renderPage } from '@/shared/test/render'

import { installedEntry, storeFetch } from './store.test.fixtures'
import { StoreApp } from './StoreApp'

afterEach(() => vi.unstubAllGlobals())

it('keeps a locally reviewed inventory and focus through package and catalog navigation', async () => {
  vi.stubGlobal('fetch', storeFetch({ installed: [installedEntry('containers', 'Containers')] }))
  const user = userEvent.setup()
  const { container } = renderPage(<StoreApp />)
  await screen.findByText('2 apps')
  await user.type(screen.getByRole('textbox'), 'containers')
  await user.click(screen.getByRole('button', { name: 'Store options' }))
  await user.click(screen.getByRole('menuitem', { name: 'Review application inventory' }))
  expect(screen.getByRole('button', { name: 'All applications' })).toHaveFocus()
  const input = container.querySelector<HTMLInputElement>('input[type=file]')!
  const file = {
    size: 100,
    text: async () =>
      JSON.stringify({
        applications: [{ id: 'files', name: 'Files', version: '1.0.0' }, { id: 'containers' }],
      }),
  }
  fireEvent.change(input, { target: { files: [file] } })
  expect(await screen.findByText('1 installed · 1 not installed')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Review Files in Store' }))
  const back = screen.getByRole('button', { name: 'Back to migration review' })
  expect(back).toHaveFocus()
  await user.click(back)
  expect(await screen.findByRole('button', { name: 'Review Files in Store' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'All applications' }))
  expect(screen.getByRole('button', { name: 'Store options' })).toHaveFocus()
  expect(screen.getByRole('textbox')).toHaveValue('containers')
  await user.click(screen.getByRole('button', { name: 'Store options' }))
  await user.click(screen.getByRole('menuitem', { name: 'Review application inventory' }))
  expect(screen.getByText('2 applications listed')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Clear review' }))
  expect(screen.getByText('Choose an inventory to compare')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Choose inventory file' })).toHaveFocus()
})
