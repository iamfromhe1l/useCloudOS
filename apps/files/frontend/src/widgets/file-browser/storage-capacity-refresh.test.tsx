import { QueryClient } from '@tanstack/react-query'
import { act, cleanup, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { fileKeys } from '@/entities/file-entry'

import { view } from './file-browser-test-fixture'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('labels cached capacity as last known after refresh and confirms recovered values', async () => {
  let failed = false
  let availableBytes = 1024
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/root') && failed)
        return new Response(
          JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'Storage unavailable' } }),
          { status: 503 },
        )
      return new Response(
        JSON.stringify(
          url.includes('/root')
            ? {
                name: 'Shared storage',
                writable: true,
                availableBytes,
                totalBytes: 2048,
                maxUploadBytes: 4096,
              }
            : { entries: [], total: 0, offset: 0, limit: 100 },
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }),
  )
  const width = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      return new DOMRect(0, 0, this.classList.contains('w-[1rem]') ? 16 : 1440, 900)
    })
  try {
    view(undefined, client)
    expect(await screen.findByRole('meter', { name: 'Available shared storage' })).toHaveAttribute(
      'aria-valuenow',
      '1024',
    )
    expect(await screen.findByText(/0 items · 1 KiB available/)).toBeVisible()
    expect(screen.getByText('50% available', { exact: true })).toBeVisible()
    expect(screen.getByRole('meter').querySelector('.uc-progress-fill')).toHaveStyle({
      width: '50%',
    })
    failed = true
    await act(async () => {
      await client.refetchQueries({ queryKey: [...fileKeys.all, 'root'] })
    })
    expect(await screen.findByRole('meter', { name: 'Last known shared storage' })).toHaveAttribute(
      'aria-valuenow',
      '1024',
    )
    expect(screen.getByText(/Last known: 1 KiB available/)).toBeVisible()
    expect(
      screen.queryByRole('meter', { name: 'Available shared storage' }),
    ).not.toBeInTheDocument()
    failed = false
    availableBytes = 0
    await act(async () => {
      await client.refetchQueries({ queryKey: [...fileKeys.all, 'root'] })
    })
    expect(await screen.findByRole('meter', { name: 'Available shared storage' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    )
    expect(screen.getByText(/0 items · 0 B available/)).toBeVisible()
    expect(screen.getByText('0% available', { exact: true })).toBeVisible()
    expect(screen.getByRole('meter').querySelector('.uc-progress-fill')).toHaveStyle({
      width: '0%',
    })
    availableBytes = 2048
    await act(async () => {
      await client.refetchQueries({ queryKey: [...fileKeys.all, 'root'] })
    })
    expect(await screen.findByText('100% available', { exact: true })).toBeVisible()
    expect(screen.getByRole('meter').querySelector('.uc-progress-fill')).toHaveStyle({
      width: '100%',
    })
    availableBytes = 2049
    await act(async () => {
      await client.refetchQueries({ queryKey: [...fileKeys.all, 'root'] })
    })
    expect(await screen.findByText('Storage capacity unknown', { exact: true })).toBeVisible()
    expect(screen.queryByRole('meter')).not.toBeInTheDocument()
  } finally {
    width.mockRestore()
  }
})
