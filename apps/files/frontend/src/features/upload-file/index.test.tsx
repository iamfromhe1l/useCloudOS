import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { UploadRequestError } from '@/shared/api/upload-request-error'

import { UploadFile } from './index'
import { planUploads } from './upload-plan'

const push = vi.fn().mockResolvedValue(undefined)
vi.mock('@usecloud/app-sdk/react', () => ({
  useAppContext: () => ({
    permissions: ['notifications.send'],
    version: 1,
    notifications: { push },
    events: { subscribe: () => () => {} },
  }),
}))

const uploadFile = vi.fn()
vi.mock('@/shared/api', () => ({
  uploadFile: (...args: unknown[]) => uploadFile(...args),
}))

function renderUpload() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const component = (writable: boolean) => (
    <QueryClientProvider client={client}>
      <UploadFile
        path="docs"
        writable={writable}
        startDisabled={false}
        max={10_000_000}
        portal={document.body}
      />
    </QueryClientProvider>
  )
  const view = render(component(true))
  return { ...view, revokeWrite: () => view.rerender(component(false)) }
}

async function chooseFiles(...names: string[]) {
  const input = screen.getByLabelText('Choose files to upload')
  await userEvent.upload(
    input,
    names.map((name) => new File(['data'], name)),
  )
}

describe('UploadFile', () => {
  afterEach(cleanup)

  beforeEach(() => {
    push.mockClear()
    uploadFile.mockReset()
  })

  it('user cancellation clears progress without error banner or notification', async () => {
    let reject!: (reason: unknown) => void
    const promise = new Promise<void>((_, rej) => {
      reject = rej
    })
    const cancel = vi.fn(() => reject(new DOMException('Upload cancelled', 'AbortError')))
    uploadFile.mockReturnValue({ promise, cancel })
    renderUpload()
    await chooseFiles('note.txt', 'next.txt')
    const cancelButton = await screen.findByRole('button', { name: 'Cancel upload' })
    await userEvent.click(cancelButton)
    expect(cancel).toHaveBeenCalledOnce()
    expect(await screen.findByText(/Cancelled in browser/)).toBeInTheDocument()
    expect(screen.getByText('Outcome unknown')).toBeVisible()
    expect(screen.getByText('Not sent')).toBeVisible()
    expect(screen.getByText(/Close and check the folder/)).toBeVisible()
    expect(screen.queryByText(/Upload complete/)).not.toBeInTheDocument()
    expect(uploadFile).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('button', { name: 'Upload files' })).toBeEnabled()
    expect(uploadFile).toHaveBeenCalledTimes(1)
  })

  it.each(['permission loss', 'leaving Files'] as const)(
    'stops the queue on %s',
    async (reason) => {
      const transfer = Promise.withResolvers<void>()
      const cancel = vi.fn(() =>
        transfer.reject(new DOMException('Upload cancelled', 'AbortError')),
      )
      uploadFile.mockReturnValue({ promise: transfer.promise, cancel })
      const view = renderUpload()
      await chooseFiles('first.txt', 'second.txt')
      if (reason === 'permission loss') view.revokeWrite()
      else view.unmount()
      await waitFor(() => expect(cancel).toHaveBeenCalledOnce())
      expect(uploadFile).toHaveBeenCalledOnce()
    },
  )

  it('confirms a successful upload and returns focus to the picker', async () => {
    uploadFile.mockReturnValue({ promise: Promise.resolve(), cancel: vi.fn() })
    renderUpload()
    await chooseFiles('note.txt')
    expect(await screen.findByText('Upload complete. Close to return to the folder.')).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('1 of 1 uploaded')
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('button', { name: 'Upload files' })).toHaveFocus()
  })

  it('real error keeps banner and sends host notification', async () => {
    uploadFile.mockImplementation(() => ({
      promise: Promise.reject(new Error('Upload connection failed')),
      cancel: vi.fn(),
    }))
    renderUpload()
    await chooseFiles('note.txt', 'next.txt')
    expect(await screen.findByText(/could not be confirmed/)).toBeInTheDocument()
    expect(screen.getByText('Destination: Shared storage / docs')).toBeVisible()
    expect(screen.getByText(/Close and check the folder/)).toBeVisible()
    expect(uploadFile).toHaveBeenCalledTimes(1)
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        'A Files upload did not complete. Check Files for details.',
      ),
    )
  })
})

it('uploads sequentially and continues after a confirmed conflict', async () => {
  let complete!: () => void
  uploadFile
    .mockReturnValueOnce({
      promise: new Promise<void>((resolve) => {
        complete = resolve
      }),
      cancel: vi.fn(),
    })
    .mockImplementationOnce(() => ({
      promise: Promise.reject(new UploadRequestError('Name already exists', 409)),
      cancel: vi.fn(),
    }))
    .mockImplementationOnce(() => ({
      promise: Promise.resolve(),
      cancel: vi.fn(),
    }))
  renderUpload()
  await chooseFiles('first.txt', 'second.txt', 'last.txt')
  expect(uploadFile).toHaveBeenCalledTimes(1)
  complete()
  expect(await screen.findByText('2 of 3 uploaded')).toBeInTheDocument()
  expect(screen.getByText('Name already exists')).toBeInTheDocument()
  expect(screen.getByText(/Close and check the folder/)).toBeVisible()
  expect(screen.queryByText(/Upload complete/)).not.toBeInTheDocument()
  expect(uploadFile.mock.calls.map(([path]) => path)).toEqual([
    'docs/first.txt',
    'docs/second.txt',
    'docs/last.txt',
  ])
  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(uploadFile).toHaveBeenCalledTimes(3)
})

it('rejects duplicate, invalid and oversized selections before uploading them', () => {
  const sources = ['valid.txt', 'valid.txt', 'long.txt', '..', '🌿'.repeat(64), '.upload-hidden']
  const files = sources.map((name, i) => new File([i === 2 ? 'large' : 'x'], name))
  expect(planUploads(files, 'docs', 2).map(({ error }) => Boolean(error))).toEqual([
    false,
    true,
    true,
    true,
    true,
    true,
  ])
  expect(() => planUploads(Array(21).fill(files[0]), 'docs', 2)).toThrow(/up to 20/)
})
