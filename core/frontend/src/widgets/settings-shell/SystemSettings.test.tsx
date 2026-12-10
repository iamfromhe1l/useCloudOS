import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { SystemSettings } from './SystemSettings'

afterEach(() => vi.unstubAllGlobals())

it('keeps basic device identity visible and exposes technical values on request', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      jsonResponse({
        hostname: 'fixture-host',
        os: { name: 'Debian', version: '13' },
        kernel: { architecture: 'aarch64', release: '6.12-fixture' },
        uptime_seconds: 123,
      }),
    ),
  )
  renderPage(<SystemSettings />)
  expect(await screen.findByText('fixture-host')).toBeVisible()
  expect(screen.getByText('Debian 13')).toBeVisible()
  const summary = screen.getByText('Technical details')
  const disclosure = summary.closest('details')
  expect(disclosure).not.toHaveAttribute('open')
  await userEvent.click(summary)
  expect(disclosure).toHaveAttribute('open')
  expect(screen.getByText('aarch64')).toBeVisible()
  expect(screen.getByText('6.12-fixture')).toBeVisible()
  await userEvent.click(summary)
  expect(disclosure).not.toHaveAttribute('open')
})

it('preserves unavailable system information feedback', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => jsonResponse({ error: { message: 'unavailable' } }, 503)),
  )
  renderPage(<SystemSettings />)
  expect(await screen.findByText('Device information unavailable')).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Device information' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled()
  expect(screen.queryByText('Technical details')).not.toBeInTheDocument()
})

it('retains the last known device values and disclosure when refreshing fails, then recovers', async () => {
  let unavailable = false
  let hostname = 'first-fixture'
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      unavailable
        ? jsonResponse({ error: { message: 'unavailable' } }, 503)
        : jsonResponse({
            hostname,
            os: { name: 'Debian', version: '13' },
            kernel: { architecture: 'aarch64', release: '6.12-fixture' },
            uptime_seconds: 123,
          }),
    ),
  )
  renderPage(<SystemSettings />)
  expect(await screen.findByText(hostname)).toBeVisible()
  const disclosure = screen.getByText('Technical details')
  await userEvent.click(disclosure)
  unavailable = true
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByText('Could not refresh device information')).toBeVisible()
  expect(screen.getByText(hostname)).toBeVisible()
  expect(screen.getByText('6.12-fixture')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Retry' })).toHaveFocus()
  unavailable = false
  hostname = 'second-fixture'
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText(hostname)).toBeVisible()
  expect(screen.queryByText('Could not refresh device information')).not.toBeInTheDocument()
  expect(disclosure.closest('details')).toHaveAttribute('open')
  expect(screen.getByRole('button', { name: 'Refresh' })).toHaveFocus()
})
