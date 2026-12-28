import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { CoreUpdateSettings } from './CoreUpdateSettings'

afterEach(() => vi.unstubAllGlobals())

const fixture = {
  running: { version: 'dev', commit: 'unknown', build_time: 'unknown' },
  target: null,
  status: 'unavailable',
  applicability: 'unknown',
  compatibility: 'unknown',
  restart: { required_after_install: true, pending: 'unknown' },
  blocker: { code: 'TRUSTED_CORE_CHANNEL_UNAVAILABLE', message: 'Fixture unavailable' },
  steps: [
    'verify-target',
    'check-compatibility',
    'prepare-recovery',
    'install-core',
    'restart-core',
    'verify-running-build',
  ].map((id) => ({ id, description: 'Fixture ' + id, status: 'blocked' })),
}

it('does not read the operator endpoint for an unconfirmed or ordinary identity', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  renderPage(<CoreUpdateSettings developerVisibility />)
  expect(
    screen.getByText('Only a signed-in administrator can check the Core update plan.'),
  ).toBeVisible()
  expect(screen.queryByRole('button')).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})

it('checks on demand, distinguishes failed reads, and keeps retry focus', async () => {
  const fetch = vi
    .fn()
    .mockImplementationOnce(() => jsonResponse({ error: { message: 'fixture detail' } }, 503))
    .mockImplementationOnce(() => jsonResponse(fixture))
    .mockImplementationOnce(() => jsonResponse({ ...fixture, target: { version: 'unsupported' } }))
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  renderPage(<CoreUpdateSettings adminId="fixture-admin" developerVisibility={false} />)
  expect(fetch).not.toHaveBeenCalled()
  await user.tab()
  expect(screen.getByRole('button', { name: 'Check Core update status' })).toHaveFocus()
  await user.keyboard('{Enter}')
  await screen.findByText(
    'Could not confirm Core update status. Check again when Core is available.',
  )
  expect(screen.queryByText('Channel not configured')).toBeNull()
  const retry = screen.getByRole('button', { name: 'Retry Core update check' })
  expect(retry).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(await screen.findByText('Channel not configured')).toBeVisible()
  expect(screen.getByText('dev')).toBeVisible()
  expect(screen.queryByText('Technical update plan')).toBeNull()
  expect(screen.getByRole('button', { name: 'Check Core update status' })).toHaveFocus()
  await user.keyboard('{Enter}')
  await screen.findByText(
    'Could not confirm Core update status. Check again when Core is available.',
  )
  expect(screen.queryByText('Channel not configured')).toBeNull()
  expect(screen.queryByText('unsupported')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(3)
  for (const [url, init] of fetch.mock.calls) {
    expect(url).toBe('/api/v1/system/core-update-plan')
    expect(init.method).toBe('GET')
  }
})

it('exposes blocked technical steps only when developer visibility is enabled', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => jsonResponse(fixture)),
  )
  renderPage(<CoreUpdateSettings adminId="fixture-admin" developerVisibility />)
  await userEvent.click(screen.getByRole('button', { name: 'Check Core update status' }))
  expect(await screen.findByText('Technical update plan')).toBeVisible()
  expect(screen.getByText('Fixture verify-target')).not.toBeVisible()
  await userEvent.click(screen.getByText('Review blocked steps'))
  expect(screen.getByText('Fixture verify-target')).toBeVisible()
  expect(screen.getByText('Fixture restart-core')).toBeVisible()
  expect(screen.getAllByText('Unknown')).toHaveLength(3)
  expect(screen.getAllByRole('button')).toHaveLength(1)
})

it('retains focus but blocks reads while administrator identity is being confirmed', async () => {
  const fetch = vi.fn(() => jsonResponse(fixture))
  vi.stubGlobal('fetch', fetch)
  const client = new QueryClient()
  const content = (confirmed: boolean) => (
    <QueryClientProvider client={client}>
      <CoreUpdateSettings
        adminId="fixture-admin"
        developerVisibility={false}
        sessionConfirmed={confirmed}
      />
    </QueryClientProvider>
  )
  const { rerender } = render(content(true))
  const action = screen.getByRole('button', { name: 'Check Core update status' })
  action.focus()
  rerender(content(false))
  expect(action).toHaveFocus()
  expect(action).toHaveAttribute('aria-disabled', 'true')
  await userEvent.keyboard('{Enter}')
  expect(fetch).not.toHaveBeenCalled()
  rerender(content(true))
  expect(action).toHaveFocus()
  await userEvent.keyboard('{Enter}')
  expect(await screen.findByText('Channel not configured')).toBeVisible()
  expect(fetch).toHaveBeenCalledTimes(1)
})
