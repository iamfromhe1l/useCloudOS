import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { localRecipes } from '@/features/catalog-recipes'
import { jsonResponse } from '@/shared/test/render'

import { RecipeSourceReview } from './RecipeSourceReview'

afterEach(() => vi.unstubAllGlobals())

it('sends only the curated name, discards late metadata after an edit and aborts on closing', async () => {
  const user = userEvent.setup()
  let resolve!: (value: Response) => void
  const pending = new Promise<Response>((done) => {
    resolve = done
  })
  const fetch = vi.fn((_url: string, _opts: RequestInit) => pending)
  vi.stubGlobal('fetch', fetch)
  render(<RecipeSourceReview entry={localRecipes[0]!} />)
  const toggle = screen.getByRole('button', { name: /Review Restic/ })
  await user.click(toggle)
  const repo = screen.getByLabelText('Repository to compare')
  const tag = screen.getByLabelText('Release tag to compare')
  const check = screen.getByRole('button', { name: 'Check GitHub' })
  await user.type(repo, 'https://github.com/example/repo?not-a-reference')
  expect(check).toBeDisabled()
  expect(fetch).not.toHaveBeenCalled()
  await user.clear(repo)
  await user.type(repo, 'restic/restic')
  await user.type(tag, 'local-only')
  await user.click(check)
  await user.click(check)
  expect(fetch).toHaveBeenCalledTimes(1)
  const options = fetch.mock.calls[0]![1]
  expect(options.body).toBe('"restic/restic"')
  await user.clear(tag)
  expect(options.signal?.aborted).toBe(true)
  await act(async () =>
    resolve(
      await jsonResponse({
        full_name: 'restic/restic',
        default_branch: 'late-result',
        fork: false,
        archived: false,
      }),
    ),
  )
  expect(screen.queryByText('late-result')).toBeNull()
  fetch.mockImplementationOnce(() => new Promise<Response>(() => {}))
  await user.click(check)
  await user.click(toggle)
  expect(fetch.mock.calls[1]![1].signal?.aborted).toBe(true)
})
