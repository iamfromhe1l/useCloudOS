import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef } from 'react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { renderPage } from '@/shared/test/render'

import { SettingsFind } from './SettingsFind'
import { SettingsShell } from './SettingsShell'

vi.mock('@/entities/application', () => ({
  AppWindow: ({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) => (
    <>
      {actions}
      {children}
    </>
  ),
}))

// jsdom lacks native modal lifecycle. Chromium exercises the actual focus trap and Escape.
beforeEach(() => {
  // The title bar tooltip measures its anchor through ResizeObserver.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  const proto = HTMLDialogElement.prototype
  if (proto.showModal === undefined) {
    Object.defineProperty(proto, 'showModal', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true
      },
    })
    Object.defineProperty(proto, 'close', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false
        this.dispatchEvent(new Event('close'))
      },
    })
    return () => {
      Reflect.deleteProperty(proto, 'showModal')
      Reflect.deleteProperty(proto, 'close')
    }
  }
})
afterEach(() => {
  vi.unstubAllGlobals()
})
it('drops an open search and privileged destinations when the session changes', async () => {
  const user = userEvent.setup()
  const page = (subject: string, admin: boolean) => (
    <MemoryRouter>
      <SettingsShell sections={{}} subject={subject} admin={admin} />
    </MemoryRouter>
  )
  const view = render(page('one:admin', true))
  const open = () => user.click(screen.getByRole('button', { name: 'Find settings' }))
  await open()
  await user.type(screen.getByRole('textbox'), 'family')
  expect(screen.getByRole('button', { name: /Manage family/ })).toBeVisible()
  view.rerender(page('one:user', false))
  expect(screen.queryByRole('dialog')).toBeNull()
  await open()
  expect(screen.getByRole('textbox')).toHaveValue('')
  expect(screen.queryByText('Manage family')).toBeNull()
  expect(screen.queryByText('Runtime review')).toBeNull()
})
it('filters locally, never chooses an ambiguous task and navigates once on explicit Enter', async () => {
  const read = vi.fn()
  vi.stubGlobal('fetch', read)
  const choose = vi.fn()
  function Fixture() {
    const trigger = useRef<HTMLButtonElement>(null)
    const search = useRef<{ open: () => void }>(null)
    return (
      <>
        <button ref={trigger} onClick={() => search.current?.open()}>
          Find settings
        </button>
        <SettingsFind admin ref={search} trigger={trigger} choose={choose} />
      </>
    )
  }
  const user = userEvent.setup()
  renderPage(<Fixture />)
  await user.click(screen.getByRole('button', { name: 'Find settings' }))
  const input = screen.getByRole('textbox', { name: 'Find settings' })
  expect(input).toHaveFocus()
  await user.type(input, 'apps{Enter}')
  expect(choose).not.toHaveBeenCalled()
  await user.clear(input)
  await user.type(input, 'runtime{Enter}')
  expect(choose).toHaveBeenCalledExactlyOnceWith('apps', 'runtime')
  expect(read).not.toHaveBeenCalled()
})

it('focuses the destination and restores the find button on Back', async () => {
  const user = userEvent.setup()
  function Fixture() {
    const navigate = useNavigate()
    return (
      <SettingsShell
        sections={{
          appearance: <h2>Theme options</h2>,
          about: (
            <>
              <h2>Build information</h2>
              <button onClick={() => void navigate(-1)}>Go back</button>
            </>
          ),
        }}
      />
    )
  }
  renderPage(<Fixture />)
  const find = () => screen.getByRole('button', { name: 'Find settings' })
  await user.click(find())
  await user.type(screen.getByRole('textbox'), 'version{Enter}')
  await waitFor(() => expect(screen.getByText('Build information')).toHaveFocus())
  await user.click(screen.getByText('Go back'))
  await waitFor(() => expect(find()).toHaveFocus())
  expect(screen.getByText('Theme options')).toBeVisible()
})
