import { useState } from 'react'

import { documentedRequirement, type LocalRecipe } from '@/features/catalog-recipes'
import { RepositoryResult, useRepositoryCheck } from '@/features/github-importer-preview'
import { PillButton, TextField, TonalSurface } from '@/shared/ui'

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
        <p className="text-body-medium">
          The {source.application} README lists <strong>{source.repository}</strong> at{' '}
          <strong>{source.tag}</strong>. This tool is distributed separately. The recipe does not
          link Files or Backup packages to GitHub releases.
        </p>
        <p className="text-body-small">
          Compare a public repository name and release tag locally. Do not enter credentials or
          URLs. Closing this review clears the comparison.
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
        <div role="status" className="space-y-1 text-body-medium">
          <p>
            {!repository
              ? 'Repository not compared'
              : matches
                ? 'Repository name matches the README'
                : 'Repository name differs from the README'}
          </p>
          <p>
            {!tag
              ? 'Release tag not compared'
              : tag === source.tag
                ? 'Exact tag label matches the README'
                : 'Release tag differs from the README'}
          </p>
          {((!matches && repository) || (tag && tag !== source.tag)) && (
            <p>Check the project and exact tag before choosing a release.</p>
          )}
        </div>
        <p className="text-body-small text-on-surface-variant">
          Only an administrator can check public metadata. Check GitHub sends only{' '}
          {source.repository} to api.github.com via this server without a GitHub token. The tag
          stays local.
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
          <PillButton aria-disabled={!review || undefined} onClick={clear}>
            {review?.kind === 'loading' ? 'Cancel check' : 'Clear result'}
          </PillButton>
        </div>
      </TonalSurface>
      <div aria-live="polite" aria-atomic="true" className="space-y-2 text-body-medium">
        {review?.kind === 'ready' ? (
          <p>GitHub returned the documented repository name at the last check.</p>
        ) : (
          <p>Public repository identity unconfirmed.</p>
        )}
        {review && <RepositoryResult review={review} />}
        <p className="text-body-small text-on-surface-variant">
          Release existence, contents, signatures, publisher trust, license and installation
          readiness remain unverified.
        </p>
      </div>
    </section>
  )
}
