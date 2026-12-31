import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { renderPage } from '@/shared/test/render'

import { ComposePreviewForm } from './ComposePreviewForm'

describe('Compose preview input', () => {
  it('clears a prior preview whenever the source changes', async () => {
    const user = userEvent.setup()
    renderPage(<ComposePreviewForm />)
    const source = screen.getByRole('textbox', { name: 'Compose YAML' })
    const result = within(screen.getByRole('region', { name: 'Compose preview' }))
    await user.type(source, 'services:\n  web:\n    image: example/web:1')
    await user.click(screen.getByRole('button', { name: 'Preview', exact: true }))
    expect(await result.findByText('example/web:1')).toBeInTheDocument()
    await user.clear(source)
    expect(result.getByText('No preview yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Preview', exact: true })).toBeDisabled()
  })

  it('reports a local read error without publishing the source', async () => {
    const user = userEvent.setup()
    renderPage(<ComposePreviewForm />)
    const file = new File(['services: {}'], 'compose.yaml', { type: 'text/yaml' })
    const read = vi.fn().mockRejectedValue(new Error('Synthetic local read error'))
    Object.defineProperty(file, 'text', { value: read })
    await user.upload(screen.getByLabelText('Choose local Compose file'), file)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The selected file could not be read.',
    )
    expect(read).toHaveBeenCalledOnce()
    expect(screen.getByRole('textbox', { name: 'Compose YAML' })).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Preview', exact: true })).toBeDisabled()
  })
})

it('ignores a pending release comparison after the input is cleared', async () => {
  const user = userEvent.setup()
  const pending = Promise.withResolvers<ArrayBuffer>()
  const digest = vi.fn(() => pending.promise)
  vi.stubGlobal('crypto', { subtle: { digest } })
  try {
    renderPage(<ComposePreviewForm />)
    await user.type(
      screen.getByRole('textbox', { name: 'Compose YAML' }),
      'services:\n  immich-server:\n    image: example/server:1',
    )
    await user.click(screen.getByRole('button', { name: 'Preview', exact: true }))
    expect(digest).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    pending.resolve(new ArrayBuffer(32))
    await pending.promise
    await user.tab()
    expect(screen.getByText('No preview yet')).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Static import plan' })).not.toBeInTheDocument()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('respects keyboard focus moved away while the release digest is pending', async () => {
  const user = userEvent.setup()
  const pending = Promise.withResolvers<ArrayBuffer>()
  const digest = vi.fn(() => pending.promise)
  vi.stubGlobal('crypto', { subtle: { digest } })
  try {
    renderPage(<ComposePreviewForm />)
    await user.type(
      screen.getByRole('textbox', { name: 'Compose YAML' }),
      'services:\n  immich-server:\n    image: example/server:1',
    )
    await user.tab()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Preview', exact: true })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(digest).toHaveBeenCalledOnce()
    await user.tab()
    const clear = screen.getByRole('button', { name: 'Clear' })
    expect(clear).toHaveFocus()
    await act(async () => {
      pending.resolve(new ArrayBuffer(32))
    })
    expect(screen.getByRole('region', { name: 'Static import plan' })).toBeVisible()
    expect(clear).toHaveFocus()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('removes the order on edit and never shows a partial graph after an invalid replacement', async () => {
  const user = userEvent.setup()
  renderPage(<ComposePreviewForm />)
  const source = screen.getByRole('textbox', { name: 'Compose YAML' })
  const preview = screen.getByRole('button', { name: 'Preview', exact: true })
  const graph = () => screen.queryByRole('region', { name: 'Service dependencies' })
  await user.click(source)
  await user.paste(
    'services:\n  web:\n    image: web:1\n    depends_on: [db]\n  db:\n    image: db:1',
  )
  await user.click(preview)
  const list = await screen.findByRole('region', { name: 'Service dependencies' })
  expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent(
    'db — No declared dependencies',
  )
  await user.click(source)
  await user.paste('\n    depends_on: [web]')
  expect(graph()).toBeNull()
  await user.click(preview)
  expect(await screen.findByText(/Dependency cycle/)).toBeVisible()
  expect(graph()).toBeNull()
})
