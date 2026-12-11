import { onlineManager } from '@tanstack/react-query'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { SystemSettings } from './SystemSettings'

afterEach(() => {
  onlineManager.setOnline(true)
  window.localStorage.removeItem('usecloudos-settings-developer-visibility')
  vi.unstubAllGlobals()
})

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
  const { unmount } = renderPage(<SystemSettings />)
  expect(await screen.findByText('fixture-host')).toBeVisible()
  expect(screen.getByText('Debian 13')).toBeVisible()
  const summary = screen.getByRole('switch', { name: 'Developer mode' })
  expect(summary).not.toBeChecked()
  await userEvent.click(summary)
  expect(summary).toBeChecked()
  expect(screen.getByText('aarch64')).toBeVisible()
  expect(screen.getByText('6.12-fixture')).toBeVisible()
  unmount()
  renderPage(<SystemSettings />)
  const restored = await screen.findByRole('switch', { name: 'Developer mode' })
  expect(restored).toBeChecked()
  expect(screen.getByText('6.12-fixture')).toBeVisible()
  await userEvent.click(restored)
  expect(restored).not.toBeChecked()
  expect(screen.queryByText('6.12-fixture')).not.toBeInTheDocument()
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
  expect(screen.queryByRole('switch', { name: 'Developer mode' })).not.toBeInTheDocument()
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
  const disclosure = screen.getByRole('switch', { name: 'Developer mode' })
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
  expect(disclosure).toBeChecked()
  expect(screen.getByRole('button', { name: 'Refresh' })).toHaveFocus()
})

const fixtureDevice = {
  hostname: 'paused-fixture',
  os: { name: 'Debian', version: '13' },
  kernel: { architecture: 'aarch64', release: '6.12-fixture' },
  uptime_seconds: 123,
}

it('explains a paused first read and resumes without duplicate requests', async () => {
  onlineManager.setOnline(false)
  const fetch = vi.fn(() => jsonResponse(fixtureDevice))
  vi.stubGlobal('fetch', fetch)
  renderPage(<SystemSettings />)
  expect(
    await screen.findByText(
      'Waiting for connection. Device information is unavailable until the read resumes.',
    ),
  ).toBeVisible()
  const waiting = screen.getByRole('button', { name: 'Waiting…' })
  expect(waiting).toHaveAttribute('aria-disabled', 'true')
  expect(screen.queryByRole('switch', { name: 'Developer mode' })).not.toBeInTheDocument()
  await userEvent.click(waiting)
  expect(fetch).not.toHaveBeenCalled()
  act(() => onlineManager.setOnline(true))
  expect(await screen.findByText(fixtureDevice.hostname)).toBeVisible()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: 'Refresh' })).toHaveFocus()
})

it('keeps cached device details honest during a paused read and preserves disclosure focus on resume', async () => {
  let hostname = fixtureDevice.hostname
  const fetch = vi.fn(() => jsonResponse({ ...fixtureDevice, hostname }))
  vi.stubGlobal('fetch', fetch)
  renderPage(<SystemSettings />)
  expect(await screen.findByText(hostname)).toBeVisible()
  const details = screen.getByRole('switch', { name: 'Developer mode' })
  await userEvent.click(details)
  act(() => onlineManager.setOnline(false))
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(
    await screen.findByText(
      'Waiting for connection. Showing last known details; current values are unconfirmed.',
    ),
  ).toBeVisible()
  expect(screen.getByText(hostname)).toBeVisible()
  expect(screen.getByText('6.12-fixture')).toBeVisible()
  const waiting = screen.getByRole('button', { name: 'Waiting…' })
  expect(waiting).toHaveAttribute('aria-disabled', 'true')
  expect(fetch).toHaveBeenCalledTimes(1)
  details.focus()
  hostname = 'resumed-fixture'
  act(() => onlineManager.setOnline(true))
  expect(await screen.findByText(hostname)).toBeVisible()
  expect(details).toHaveFocus()
  expect(details).toBeChecked()
})
