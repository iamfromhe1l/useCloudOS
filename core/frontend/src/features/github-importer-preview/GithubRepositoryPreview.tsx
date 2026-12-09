import { useRef, useState } from 'react'

import { EmptyState, ErrorState, PillButton, TextField, TonalSurface } from '@/shared/ui'

import { previewRepository, type RepositoryMetadata } from './repository'

export function GithubRepositoryPreview({ fixtures }: { fixtures: readonly RepositoryMetadata[] }) {
  const [input, setInput] = useState('')
  const [submitted, setSubmitted] = useState<string | null>(null)
  const result = submitted === null ? null : previewRepository(submitted, fixtures)
  const form = useRef<HTMLFormElement>(null)

  return (
    <section aria-label="GitHub repository preview" className="mx-auto max-w-3xl min-w-0 space-y-4">
      <header>
        <h2 className="text-title-large font-semibold">GitHub repository preview</h2>
        <p className="mt-1 text-body-small text-on-surface-variant">
          Offline preview using supplied local metadata. No repository is downloaded or contacted.
        </p>
      </header>
      <TonalSurface>
        <form
          ref={form}
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            setSubmitted(input)
          }}
        >
          <TextField
            label="Repository link"
            value={input}
            placeholder="https://github.com/owner/repository"
            maxLength={180}
            autoComplete="off"
            onChange={(event) => {
              setInput(event.target.value)
              setSubmitted(null)
            }}
          />
          <p className="text-body-small text-on-surface-variant">
            Use a GitHub repository link or owner/repository.
          </p>
          <div className="flex flex-wrap gap-2">
            <PillButton type="submit" disabled={!input.trim()}>
              Preview
            </PillButton>
            <PillButton
              type="button"
              tone="neutral"
              disabled={!input}
              onClick={() => {
                setInput('')
                setSubmitted(null)
                form.current?.querySelector('input')?.focus()
              }}
            >
              Clear
            </PillButton>
          </div>
        </form>
      </TonalSurface>
      <div aria-live="polite" className="space-y-3">
        {!result ? (
          <EmptyState
            title="No repository preview"
            message="Enter a repository reference to check the supplied local metadata."
          />
        ) : result.kind === 'invalid' ? (
          <ErrorState
            title="Invalid repository reference"
            message="Enter a repository link or owner/repository, without a branch or file path."
          />
        ) : result.kind === 'unavailable' ? (
          <div className="min-w-0 wrap-anywhere">
            <EmptyState
              title="Local metadata unavailable"
              message={
                'No supplied metadata matches ' +
                result.repository +
                '. This does not establish whether the repository exists.'
              }
            />
          </div>
        ) : (
          <TonalSurface className="space-y-4">
            <div>
              <h3 className="text-title-large font-semibold wrap-anywhere">
                {result.metadata.name}
              </h3>
              <p className="text-body-small wrap-anywhere text-on-surface-variant">
                github.com/{result.repository}
              </p>
              <p className="mt-2 text-body-medium wrap-anywhere">
                {result.metadata.description ?? 'Description not supplied'}
              </p>
            </div>
            <p className="text-body-small text-on-surface-variant">
              Local declarations only. Versions, publisher trust, compatibility and availability are
              not verified.
            </p>
            <dl className="space-y-3 text-body-medium">
              <div>
                <dt className="text-label-medium text-on-surface-variant">Declared reference</dt>
                <dd className="wrap-anywhere">{result.metadata.reference ?? 'Not supplied'}</dd>
              </div>
              <div>
                <dt className="text-label-medium text-on-surface-variant">Declared version</dt>
                <dd className="wrap-anywhere">{result.metadata.version ?? 'Not supplied'}</dd>
              </div>
              <div>
                <dt className="text-label-medium text-on-surface-variant">Package metadata</dt>
                <dd>
                  {result.metadata.packages === null ? (
                    'Not supplied'
                  ) : result.metadata.packages.length === 0 ? (
                    'None declared'
                  ) : (
                    <ul className="list-disc space-y-1 pl-5">
                      {result.metadata.packages.map((item, index) => (
                        <li key={index} className="wrap-anywhere">
                          {item.name} · {item.version ?? 'Version not supplied'}
                        </li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-label-medium text-on-surface-variant">
                  Declared Compose services
                </dt>
                <dd>
                  {result.metadata.composeServices === null ? (
                    'Not supplied'
                  ) : result.metadata.composeServices.length === 0 ? (
                    'None declared'
                  ) : (
                    <ul className="list-disc space-y-1 pl-5">
                      {result.metadata.composeServices.map((name, index) => (
                        <li key={index} className="wrap-anywhere">
                          {name}
                        </li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
            </dl>
          </TonalSurface>
        )}
      </div>
    </section>
  )
}
