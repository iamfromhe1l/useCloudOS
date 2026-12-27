import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { checkRepository } from './publicRepository'
import { PublicRepositoryReview } from './PublicRepositoryReview'

afterEach(() => vi.unstubAllGlobals())

it('rejects non-root names before sending any request', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  for (const input of [
    'a/.',
    'a/..',
    'a/b.git',
    'a/b/',
    'https://github.com/a/b/tree/main',
    'https://github.com/a/b.git',
    'https://github.com/a/b?token=x',
    'https://github.com@example.org/a/b',
    'a/b#x',
    'a/b?q',
    'a/%2e',
    'a--b/c',
    'a:b/c',
    'a/b/c',
  ]) {
    expect(await checkRepository(input, new AbortController().signal)).toEqual({
      kind: 'error',
      reason: 'invalid',
    })
  }
  expect(fetch).not.toHaveBeenCalled()
})

it('ignores late responses after edit and cancels the next lookup when leaving', async () => {
  const user = userEvent.setup()
  let resolve!: (response: Response) => void
  const pending = new Promise<Response>((done) => {
    resolve = done
  })
  const fetch = vi.fn((_path: string, _init: RequestInit) => pending)
  vi.stubGlobal('fetch', fetch)
  const { unmount } = render(<PublicRepositoryReview back={() => {}} />)
  const input = screen.getByRole('textbox')
  await user.type(input, 'Owner/First{Enter}{Enter}')
  expect(fetch).toHaveBeenCalledTimes(1)
  const init = fetch.mock.calls[0]![1]
  expect(init.body).toBe('"owner/first"')
  await user.type(input, 'x')
  expect(init.signal?.aborted).toBe(true)
  await act(async () =>
    resolve(
      Response.json({
        full_name: 'Owner/First',
        default_branch: 'main',
        fork: false,
        archived: false,
      }),
    ),
  )
  expect(screen.queryByText('Review plan')).toBeNull()
  fetch.mockReturnValueOnce(new Promise(() => {}))
  await user.keyboard('{Enter}')
  unmount()
  expect(fetch.mock.calls[1]![1].signal?.aborted).toBe(true)
})

it('distinguishes a branch label from a verified release', async () => {
  const user = userEvent.setup()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        full_name: 'Demo/App',
        default_branch: 'release',
        fork: false,
        archived: false,
      }),
    ),
  )
  render(<PublicRepositoryReview back={() => {}} />)
  await user.type(screen.getByRole('textbox'), 'demo/app{Enter}')
  expect(await screen.findByText(/immutable revision/)).toBeVisible()
  expect(screen.getByText(/Installation eligibility is unknown/)).toBeVisible()
})
