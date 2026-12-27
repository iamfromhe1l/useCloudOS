import { type PackageMetadata, permissionMetadata } from '@usecloud/manifest'
import { useRef, useState } from 'react'

import { TrustBadge } from '@/entities/application'
import { localRecipes, validateRecipe } from '@/features/catalog-recipes'
import { InstallDecisionSummary } from '@/features/install-app'
import { Icon, PillButton, StatusChip, TextField, TonalSurface } from '@/shared/ui'

import { compareImport, supportedImage, type Target } from './import-comparison'

type Catalog = { catalog?: readonly PackageMetadata[] }

function Match({ target, catalog }: Catalog & { target: Target }) {
  const { candidate, reason } = compareImport(target, catalog)
  if (!candidate)
    return (
      <p className="flex items-start gap-2 text-body-small">
        <Icon name="info" className="size-5 shrink-0" />
        {reason}
      </p>
    )
  const { manifest, trust, signature } = candidate
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-title-medium font-semibold">
          Catalog match · {manifest.metadata.name} {manifest.metadata.version}
        </h4>
        <TrustBadge trust={trust} />
      </div>
      <dl className="grid gap-2 text-body-small sm:grid-cols-[1fr_2fr]">
        <div>
          <dt className="text-label-medium text-on-surface-variant">Signing publisher</dt>
          <dd>{signature?.publisherName ?? 'Not provided'}</dd>
        </div>
        <div>
          <dt className="text-label-medium text-on-surface-variant">Requested access:</dt>
          <dd>
            {manifest.permissions.length ? (
              <ul className="list-disc pl-4">
                {manifest.permissions.map((id) => (
                  <li key={id}>{permissionMetadata[id].title}</li>
                ))}
              </ul>
            ) : (
              'None'
            )}
            <span className="block text-on-surface-variant">No grants changed.</span>
          </dd>
        </div>
      </dl>
      <p className="flex gap-2 text-body-small">
        <Icon name="info" className="size-5 shrink-0" />
        {trust === 'verified'
          ? 'Only the package signing key is trusted. Review access in Store.'
          : trust === 'signed'
            ? 'Publisher key not trusted. Verify its identity independently before proceeding.'
            : 'No verified signature. Ask the publisher for a signed package.'}
      </p>
      <details>
        <summary className="min-h-11 cursor-pointer py-3 text-label-large text-primary">
          Package details · {manifest.metadata.name}
        </summary>
        <InstallDecisionSummary selected={candidate} local={false} />
      </details>
    </div>
  )
}

export function ImportComparison({ catalog }: Catalog) {
  const form = useRef<HTMLFormElement>(null)
  const [input, setInput] = useState('')
  const [choice, setChoice] = useState<string | null>(null)
  const image = input.trim()
  const selected = localRecipes.find((item) => item.id === choice)
  const result = selected && validateRecipe(selected.source)
  return (
    <section
      aria-label="Local catalog comparison"
      className="space-y-3 text-body-medium wrap-anywhere"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Icon name="deployedCode" className="size-6" />
        <h2 className="text-title-large font-semibold">Compare with Store</h2>
        <StatusChip>Local only</StatusChip>
      </div>
      <TonalSurface className="space-y-3">
        <p id="image-guide" className="text-body-small text-on-surface-variant">
          Check exclusions in Containers → Compose preview. Paste one image reference without YAML
          or credentials.
        </p>
        <form
          ref={form}
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (image) setChoice('image')
          }}
        >
          <div className="min-w-0 flex-1 basis-64">
            <TextField
              label="Compose image reference"
              aria-describedby="image-guide"
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              value={input}
              onChange={(e) => {
                setInput(e.target.value)
                setChoice(null)
              }}
            />
          </div>
          <PillButton type="submit" tone={image ? 'primary' : 'neutral'} disabled={!image}>
            Compare image
          </PillButton>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-label-medium text-on-surface-variant">Local recipe</h3>
          {localRecipes.map((item) => (
            <PillButton
              key={item.id}
              tone="neutral"
              aria-pressed={choice === item.id}
              onClick={() => {
                setInput('')
                setChoice(item.id)
              }}
            >
              {item.label}
            </PillButton>
          ))}
          <PillButton
            tone="quiet"
            className="sm:ml-auto"
            disabled={!choice && !input}
            onClick={() => {
              setInput('')
              setChoice(null)
              form.current?.querySelector('input')?.focus()
            }}
          >
            Reset comparison
          </PillButton>
        </div>
      </TonalSurface>
      <div aria-live="polite">
        {choice && (
          <TonalSurface className="space-y-3">
            <h3 className="text-title-medium">
              {selected ? 'Recipe IDs and versions' : 'Exact image comparison'}
            </h3>
            {choice === 'image' &&
              (supportedImage(image) ? (
                <>
                  <p className="font-mono text-body-small">
                    <bdi>{image}</bdi>
                  </p>
                  {!image.includes('@sha256:') && (
                    <p className="text-body-small">
                      Tags can change. Verify the image digest before relying on a tag.
                    </p>
                  )}
                  <Match catalog={catalog} target={{ image }} />
                </>
              ) : (
                <p>Use one literal image with an explicit tag or SHA-256 digest.</p>
              ))}
            {result &&
              ('error' in result ? (
                <p>{result.error}</p>
              ) : (
                result.recipe.applications.map((app) => (
                  <div className="space-y-2 border-t border-outline-variant pt-3" key={app.id}>
                    <h4 className="text-title-medium">
                      {app.name} · {app.id} {app.version}
                    </h4>
                    <p className="text-body-small text-on-surface-variant">
                      {app.upstream} · Requires {app.requirements.join(', ') || 'nothing declared'}
                    </p>
                    <Match catalog={catalog} target={{ app }} />
                  </div>
                ))
              ))}
            <p className="text-body-small text-on-surface-variant">
              A match does not verify GitHub origin, Compose compatibility or host readiness.
              Nothing installed.
            </p>
          </TonalSurface>
        )}
      </div>
    </section>
  )
}
