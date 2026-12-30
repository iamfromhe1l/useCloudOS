import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { PublishedPorts } from './index'

const access = vi.hoisted(() => ({ allowed: true }))
const item = {
  id: 'a',
  name: 'Photos',
  state: 'running',
  image: 'example',
  status: 'Up',
  created_at: '',
}
const detail = { ...item, ports: [{ host_port: 9080, container_port: 80, protocol: 'tcp' }] }
afterEach(() => {
  vi.unstubAllGlobals()
  access.allowed = true
})
it.each(['cancel', 'revoke', 'close'])('discards late data on %s', async (mode) => {
  const user = userEvent.setup()
  const client = new QueryClient()
  const pending = Promise.withResolvers<Response>()
  const get = vi.fn().mockReturnValue(pending.promise)
  vi.stubGlobal('fetch', get)
  const view = () => (
    <QueryClientProvider client={client}>
      {access.allowed && <PublishedPorts items={[item]} />}
    </QueryClientProvider>
  )
  const { rerender } = render(view())
  const click = (name: string) => user.click(screen.getByRole('button', { name }))
  await click('Ports')
  await user.click(screen.getByRole('checkbox'))
  expect(get).not.toHaveBeenCalled()
  await click('Review ports')
  if (mode === 'cancel') await click('Cancel review')
  if (mode === 'close') await user.keyboard('{Escape}')
  if (mode === 'revoke') {
    access.allowed = false
    rerender(view())
  }
  expect(get.mock.calls[0]?.[1].signal.aborted).toBe(true)
  await act(async () => {
    pending.resolve(Response.json(detail))
    await pending.promise
  })
  expect(screen.queryByText(/9080/)).toBeNull()
  expect(get).toHaveBeenCalledTimes(1)
})
