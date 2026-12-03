import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { UploadFile } from './index'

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
  return render(
    <QueryClientProvider client={client}>
      <UploadFile path="docs" disabled={false} max={10_000_000} />
    </QueryClientProvider>,
  )
}

async function chooseFile() {
  const input = screen.getByLabelText('Choose file to upload')
  await userEvent.upload(input, new File(['data'], 'note.txt'))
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
    await chooseFile()
    const cancelButton = await screen.findByRole('button', { name: 'Cancel upload' })
    await userEvent.click(cancelButton)
    expect(cancel).toHaveBeenCalledOnce()
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
    expect(screen.queryByText('Upload cancelled')).not.toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Upload file' })).toBeEnabled()
  })

  it('real error keeps banner and sends host notification', async () => {
    uploadFile.mockImplementation(() => ({
      promise: Promise.reject(new Error('Upload connection failed')),
      cancel: vi.fn(),
    }))
    renderUpload()
    await chooseFile()
    expect(await screen.findByText('Upload connection failed')).toBeInTheDocument()
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        'A Files upload did not complete. Check Files for details.',
      ),
    )
  })
})
