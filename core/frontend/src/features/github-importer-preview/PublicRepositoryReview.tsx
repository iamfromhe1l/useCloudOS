import { useEffect, useRef, useState } from 'react'

import { ErrorState, Icon, PillButton, StatusChip, TextField, TonalSurface } from '@/shared/ui'

import { checkRepository, failures, type Review } from './publicRepository'

export function RepositoryResult({ review }: { review: Review }) {
  if (review.kind === 'loading') return <p>Checking public metadata…</p>
  if (review.kind === 'error') {
    const [title, message] = failures[review.reason]
    return <ErrorState title={title} message={message} />
  }
  const { full_name, default_branch, archived, fork } = review.metadata
  return (
    <TonalSurface className="space-y-4 wrap-anywhere">
      <div>
        <p className="text-label-medium text-on-surface-variant">
          Public repository returned by GitHub
        </p>
        <h3 className="text-title-large font-semibold">{full_name}</h3>
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-3 text-body-medium">
        <div className="min-w-0">
          <dt className="text-label-medium text-on-surface-variant">Default branch</dt>
          <dd>
            <bdi>{default_branch}</bdi>
          </dd>
        </div>
        <div>
          <dt className="text-label-medium text-on-surface-variant">Archive status</dt>
          <dd>{archived ? 'Archived' : 'Not archived'}</dd>
        </div>
        <div>
          <dt className="text-label-medium text-on-surface-variant">Repository type</dt>
          <dd>{fork ? 'Fork' : 'Not a fork'}</dd>
        </div>
      </dl>
      <div className="space-y-2 border-t border-outline-variant pt-3 text-body-medium">
        <h3 className="text-title-medium font-semibold">Review plan</h3>
        <p>
          {archived
            ? 'Pause here. This repository is archived. Look for a maintained source.'
            : 'The default branch can change. Select an immutable revision before reviewing a package.'}
        </p>
        {fork && <p>Check the fork against its upstream project before choosing a publisher.</p>}
        <p className="text-body-small text-on-surface-variant">
          No release, package, Compose file or publisher was verified. Installation eligibility is
          unknown.
        </p>
      </div>
    </TonalSurface>
  )
}

export function useRepositoryCheck() {
  const [review, setReview] = useState<Review | null>(null)
  const pending = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      pending.current?.abort()
    },
    [],
  )
  function clear() {
    pending.current?.abort()
    pending.current = null
    setReview(null)
  }
  async function check(input: string) {
    if (pending.current || !input.trim()) return
    const controller = new AbortController()
    pending.current = controller
    setReview({ kind: 'loading' })
    const next = await checkRepository(input, controller.signal)
    if (!controller.signal.aborted) {
      pending.current = null
      setReview(next)
    }
  }
  return { review, clear, check }
}

export function PublicRepositoryReview({ back }: { back: () => void }) {
  const [input, setInput] = useState('')
  const { review, clear, check } = useRepositoryCheck()
  const backRef = useRef<HTMLButtonElement>(null)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    backRef.current?.focus()
  }, [])
  function edit(value: string) {
    clear()
    setInput(value)
  }
  return (
    <div className="mx-auto max-w-3xl min-w-0 space-y-4">
      <PillButton
        ref={backRef}
        tone="quiet"
        onClick={back}
        icon={<Icon name="arrowBack" className="size-5" />}
      >
        All applications
      </PillButton>
      <section aria-label="GitHub repository review" className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Icon name="cloud" className="size-6" />
          <h2 className="text-title-large font-semibold">Local import plan</h2>
          <StatusChip tone="info">Public GitHub</StatusChip>
        </div>
        <p className="text-body-small text-on-surface-variant">
          Independent checks · Leaving clears the plan.
        </p>
        <TonalSurface>
          <form
            ref={form}
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              void check(input)
            }}
          >
            <TextField
              label="Public repository"
              placeholder="owner/repository or public GitHub root link"
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              aria-describedby="github-disclosure"
              value={input}
              onChange={(event) => edit(event.target.value)}
            />
            <p id="github-disclosure" className="text-body-small text-on-surface-variant">
              Check GitHub sends owner/repository from this server to api.github.com. No token or
              file downloads.
            </p>
            <div className="flex flex-wrap gap-2">
              <PillButton
                type="submit"
                tone={input.trim() ? 'primary' : 'neutral'}
                disabled={!input.trim()}
                aria-disabled={review?.kind === 'loading'}
              >
                Check GitHub
              </PillButton>
              <PillButton
                type="button"
                tone="neutral"
                disabled={!input}
                onClick={() => {
                  edit('')
                  form.current?.querySelector('input')?.focus()
                }}
              >
                Clear
              </PillButton>
            </div>
          </form>
        </TonalSurface>
        <div aria-live="polite" aria-atomic="true">
          {review && <RepositoryResult review={review} />}
        </div>
      </section>
    </div>
  )
}
