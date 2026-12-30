import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { renderPage } from '@/shared/test/render'

import { PublisherTrust } from './index'
import { Revocation } from './Revocation'

const publisher = {
  keyId: 'a'.repeat(64),
  name: 'Fixture',
  publisherId: 'one',
  trusted: true,
  revoked: false,
}
const app = { id: 'notes', version: '1.0.0', status: 'running' }
const preview = {
  ...publisher,
  revision: 'b'.repeat(64),
  saved: false,
  apps: [app],
}
afterEach(() => vi.unstubAllGlobals())

it.each(['lost', 'legacy', 'changed', 'mismatch', 'failed'])(
  'does not retry or infer a stop after %s',
  async (mode) => {
    const user = userEvent.setup()
    const calls: RequestInit[] = []
    vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
      expect(url).toBe('/api/v1/publishers/' + publisher.keyId + '/impact')
      calls.push(options)
      if (options.method === 'GET') return Response.json(preview)
      if (mode === 'lost') throw Error('private')
      if (mode === 'legacy') return new Response(null, { status: 204 })
      if (mode === 'changed') return Response.json({}, { status: 409 })
      return Response.json({
        ...preview,
        saved: true,
        apps: [
          {
            ...app,
            id: mode === 'mismatch' ? 'other' : app.id,
            stop: 'failed',
          },
        ],
      })
    })
    renderPage(<Revocation publisher={publisher} disabled={false} />)
    const trigger = screen.getByRole('button', { name: 'Review revocation' })
    await user.click(trigger)
    await screen.findByText('notes · 1.0.0')
    expect(calls.map((c) => c.method)).toEqual(['GET'])
    await user.click(screen.getByRole('button', { name: 'Revoke key' }))
    await screen.findByText(
      mode === 'failed'
        ? 'Stop command failed'
        : mode === 'changed'
          ? /review changed/
          : /result is unknown/,
    )
    expect(screen.queryByText(/Stop command succeeded|private/)).toBeNull()
    expect(calls.map((c) => c.method)).toEqual(['GET', 'DELETE'])
    expect(calls[1].headers).toMatchObject({
      'If-Match': '"' + preview.revision + '"',
    })
    expect(calls.every((c) => c.cache === 'no-store')).toBe(true)
    expect(screen.queryByRole('button', { name: 'Revoke key' })).toBeNull()
  },
)

it.each(['saved', 'lost', 'denied'])(
  'keeps the outcome across list failures unless denied: %s',
  async (mode) => {
    const user = userEvent.setup()
    const client = new QueryClient()
    client.setQueryData(['session'], { role: 'admin', id: 'owner' })
    let writes = 0
    vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
      if (url === '/api/v1/publishers')
        return writes
          ? Response.json({}, { status: mode === 'denied' ? 403 : 503 })
          : Response.json({ publishers: [publisher] })
      if (options.method === 'GET') return Response.json(preview)
      writes++
      if (mode === 'lost') throw Error('lost')
      return Response.json({
        ...preview,
        saved: true,
        apps: [{ ...app, stop: 'failed' }],
      })
    })
    render(
      <QueryClientProvider client={client}>
        <PublisherTrust />
      </QueryClientProvider>,
    )
    await user.click(await screen.findByText('Review revocation'))
    await user.click(await screen.findByText('Revoke key'))
    if (mode === 'denied') {
      await screen.findByText(/requires administrator/)
      expect(screen.queryByRole('dialog')).toBeNull()
    } else {
      await screen.findByText(/Publisher list unavailable/)
      expect(
        screen.getByText(mode === 'lost' ? /result is unknown/ : /Stop command failed/),
      ).toBeTruthy()
      expect(screen.queryByText(/requires administrator/)).toBeNull()
    }
    expect(writes).toBe(1)
  },
)
