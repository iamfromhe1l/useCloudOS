import { useState } from 'react'

import { documentedRequirement, type LocalRecipe } from '@/features/catalog-recipes'
import { RepositoryResult, useRepositoryCheck } from '@/features/github-importer-preview'
import { PillButton, StatusChip, TextField, TonalSurface } from '@/shared/ui'

export function RecipeSourceReview({ entry }: { entry: LocalRecipe }) {
  const source = documentedRequirement(entry)
  const [open, setOpen] = useState(false)
  if (!source) return null
  return (
    <div className="space-y-3">
      <PillButton aria-expanded={open} onClick={() => setOpen(!open)}>
        Review {source.requirement} source
      </PillButton>
      {open && <SourceComparison source={source} />}
    </div>
  )
}

function SourceComparison({
  source,
}: {
  source: NonNullable<ReturnType<typeof documentedRequirement>>
}) {
  const [repository, setRepository] = useState('')
  const [tag, setTag] = useState('')
  const { review, clear, check } = useRepositoryCheck()
  const matches = repository.toLowerCase() === source.repository
  return (
    <section aria-label="Requirement source review" className="space-y-3 wrap-anywhere">
      <TonalSurface className="space-y-3">
        <h3 className="text-title-medium font-semibold">
          {source.application} requirement · {source.requirement}
        </h3>
        <div className="flex flex-wrap items-center gap-2 text-label-large">
          <StatusChip tone="neutral">README</StatusChip>
          <code>{source.repository}</code>
          <code>{source.tag}</code>
        </div>
        <p className="text-body-small">
          Separate tool · No Files or Backup release binding. Compare locally without credentials or
          URLs.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Repository to compare"
            placeholder="owner/repository"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={140}
            value={repository}
            onChange={(e) => {
              clear()
              setRepository(e.target.value)
            }}
          />
          <TextField
            label="Release tag to compare"
            placeholder="vX.Y.Z"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={128}
            value={tag}
            onChange={(e) => {
              clear()
              setTag(e.target.value)
            }}
          />
        </div>
        <div role="status" className="flex flex-wrap gap-2 text-label-medium">
          <StatusChip tone={!repository ? 'neutral' : matches ? 'info' : 'warning'}>
            {!repository
              ? 'Repository not compared'
              : matches
                ? 'Repository name matches the README'
                : 'Repository name differs from the README'}
          </StatusChip>
          <StatusChip tone={!tag ? 'neutral' : tag === source.tag ? 'info' : 'warning'}>
            {!tag
              ? 'Release tag not compared'
              : tag === source.tag
                ? 'Exact tag label matches the README'
                : 'Release tag differs from the README'}
          </StatusChip>
        </div>
      </TonalSurface>
      <div className="grid gap-2 rounded-2xl bg-surface-container-high p-3">
        <h4 className="text-label-large">External check · Administrator only</h4>
        <p className="text-body-small">
          This server sends only <code>{source.repository}</code> to api.github.com without a token.
          The tag stays local.
        </p>
        <div className="flex flex-wrap gap-2">
          <PillButton
            disabled={!matches}
            aria-disabled={review?.kind === 'loading' || undefined}
            onClick={() => {
              if (matches) void check(source.repository)
            }}
          >
            Check GitHub
          </PillButton>
          <PillButton tone="quiet" aria-disabled={!review || undefined} onClick={clear}>
            {review?.kind === 'loading' ? 'Cancel check' : 'Clear result'}
          </PillButton>
        </div>
      </div>
      <div aria-live="polite" aria-atomic="true" className="space-y-2 text-body-medium">
        {review?.kind === 'ready' ? (
          <div
            className="grid gap-2 rounded-2xl bg-surface-container-high p-3"
            role="group"
            aria-label="GitHub result"
          >
            <div className="flex flex-wrap items-center gap-2 text-label-large">
              <StatusChip tone="info">Name matched at last check</StatusChip>
              <bdi className="font-mono">{review.metadata.full_name}</bdi>
              <span>
                Default branch · <bdi>{review.metadata.default_branch}</bdi>
              </span>
              <StatusChip tone={review.metadata.archived ? 'warning' : 'neutral'}>
                {review.metadata.archived ? 'Archived · Find a maintained source' : 'Not archived'}
              </StatusChip>
              <StatusChip tone={review.metadata.fork ? 'warning' : 'neutral'}>
                {review.metadata.fork ? 'Fork · Check upstream' : 'Not a fork'}
              </StatusChip>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 text-body-small">
              <strong>Unverified</strong>
              <span>
                Release &amp; contents · Package &amp; Compose · Signatures · License · Publisher
                trust · Install readiness
              </span>
            </div>
            {!review.metadata.archived && (
              <p className="text-label-medium">
                Branches can change · Compare an immutable revision before choosing a package.
              </p>
            )}
          </div>
        ) : (
          <>
            <p>Public repository identity unconfirmed.</p>
            {review && <RepositoryResult review={review} />}
            <p className="text-body-small text-on-surface-variant">
              Release existence, contents, signatures, trust, license and install readiness are
              unverified.
            </p>
          </>
        )}
      </div>
    </section>
  )
}
