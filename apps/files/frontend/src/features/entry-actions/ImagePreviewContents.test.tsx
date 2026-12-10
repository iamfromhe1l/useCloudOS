import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ImagePreviewContents } from './ImagePreviewContents'

const sample = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAMAAAAB4CAIAAAArJ2pIAAABmElEQVR42u3dQQ3CQBRF0W8FE5XCGg9IwgUmWOMACewgQUADpE3735zkKng5i1l0OjUdTtLflQkEkAASQAJIAkgACSABJAEkgASQAJIAEkACSABJAAkgASSABJAEkADautv1+X3mAuhnNDABtDCdkRkVOmsEEDoYAbSpnkEMFT0MAbRTOiMwKnoYAqiBnlRDRQ9DAAEE0Bh68gwVPQwB1ExPkiGAAAKooZ4YQwABBFBPPRmGAAIIoLZ6AgwBBBBAAAEEEED0jGgIIIAAAggggAACCCCAAAIIIIAAAggggAACCCCAAAIIIIAAAggggAACyPdAAAEEEEAAAQQQQO6FAQQQQAy5Gw8QQAC1MpQxNUAAAdTQUMzOsYAmf2kFKNJQ2MIAAQRQH0N58+YDmrzWA1CAodRhRwG0IaPsSZcHdD5etOcAEkACCCCAAAIIIAEkgAACCCCAABJAAmi2x/2l9QJIAAEEkDOQMxBAAkgACSCAAAJIACkfkIYKIAEkgASQAJIAEkACSABJAAkgASSAJIAEkAASQNKnN5zQdvNWc72PAAAAAElFTkSuQmCC',
  ),
  (char) => char.charCodeAt(0),
)

// jsdom does not implement object URLs, so the ready state needs a stub.
function stubObjectURL() {
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: vi.fn(() => 'blob:preview'),
      revokeObjectURL: vi.fn(),
    }),
  )
}

function stubFetch(body: BodyInit) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body)),
  )
}

// The shared setup stubs ResizeObserver, but unstubAllGlobals below would
// remove it; re-stub it so the viewer's effect always finds it.
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows the viewer with a temporary object URL once the image is ready', async () => {
  stubObjectURL()
  stubFetch(sample)
  render(<ImagePreviewContents name="Landscape.png" path="Landscape.png" format="png" />)
  const image = await screen.findByRole('img', { name: 'Landscape.png' })
  expect(image).toHaveAttribute('src', 'blob:preview')
  expect(screen.getByRole('region', { name: 'Image view area' })).toBeInTheDocument()
})

it('zooms with the toolbar controls and reports the scale', async () => {
  stubObjectURL()
  stubFetch(sample)
  render(<ImagePreviewContents name="Landscape.png" path="Landscape.png" format="png" />)
  await screen.findByRole('img', { name: 'Landscape.png' })
  const zoomIn = screen.getByRole('button', { name: 'Zoom in' })
  const fit = screen.getByRole('button', { name: 'Fit' })
  const full = screen.getByRole('button', { name: '100%' })
  expect(fit).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(zoomIn)
  await screen.findByText('125%')
  expect(fit).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(full)
  await waitFor(() => expect(full).toHaveAttribute('aria-pressed', 'true'))
  expect(screen.queryByText('125%')).not.toBeInTheDocument()
  fireEvent.click(fit)
  await waitFor(() => expect(fit).toHaveAttribute('aria-pressed', 'true'))
})

it('zooms with keyboard shortcuts on the viewport region', async () => {
  stubObjectURL()
  stubFetch(sample)
  render(<ImagePreviewContents name="Landscape.png" path="Landscape.png" format="png" />)
  await screen.findByRole('img', { name: 'Landscape.png' })
  const viewport = screen.getByRole('region', { name: 'Image view area' })
  fireEvent.keyDown(viewport, { key: '+' })
  await screen.findByText('125%')
  fireEvent.keyDown(viewport, { key: '-' })
  await waitFor(() => expect(screen.queryByText('125%')).not.toBeInTheDocument())
})

it('shows an error state when the bytes are not a supported image', async () => {
  stubObjectURL()
  stubFetch('not a PNG image')
  render(<ImagePreviewContents name="Broken.png" path="Broken.png" format="png" />)
  expect(await screen.findByRole('alert')).toHaveTextContent(/Unable to preview image/)
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
})
