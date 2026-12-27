import { type PackageMetadata, permissionMetadata } from '@usecloud/manifest'
import { useRef, useState } from 'react'

import { TrustBadge } from '@/entities/application'
import { localRecipes, validateRecipe } from '@/features/catalog-recipes'
import { InstallDecisionSummary } from '@/features/install-app'
import { PillButton, TextField, TonalSurface } from '@/shared/ui'

import { compareImport, supportedImage, type Target } from './import-comparison'

type Catalog = { catalog?: readonly PackageMetadata[] }

function Match({ target, catalog }: Catalog & { target: Target }) {
  const { candidate, reason } = compareImport(target, catalog)
  if (!candidate) return <p>{reason}</p>
  const { manifest, trust, signature } = candidate
  return (
    <div className="space-y-2">
      <p className="text-title-medium">
        Catalog match · {manifest.metadata.name} {manifest.metadata.version}
      </p>
      <InstallDecisionSummary selected={candidate} local={false} />
      <div className="flex flex-wrap items-center gap-2">
        Signing publisher: {signature?.publisherName ?? 'Not provided'} <TrustBadge trust={trust} />
      </div>
      <p>
        Requested access:{' '}
        {manifest.permissions.map((id) => permissionMetadata[id].title).join(', ') || 'None'}. No
        grants changed.
      </p>
      <p>
        {trust === 'verified'
          ? 'Review this package and its requested access in Store. Only the package signing key is trusted.'
          : trust === 'signed'
            ? 'Publisher key not trusted. Verify its identity independently before proceeding.'
            : 'No verified signature. Ask the publisher for a signed package.'}
      </p>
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
      <h2 className="text-title-large font-semibold">Compare with Store</h2>
      <TonalSurface className="space-y-3">
        <p id="image-guide">
          In Containers → Compose preview, review excluded declarations first. Copy one image
          reference from the static plan. Leave out YAML and credentials. This check stays in your
          browser.
        </p>
        <form
          ref={form}
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (image) setChoice('image')
          }}
        >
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
          <PillButton type="submit" disabled={!image}>
            Compare image
          </PillButton>
        </form>
        <h3 className="text-title-medium">Or review a local recipe</h3>
        <div className="flex flex-wrap gap-2">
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
                  {!image.includes('@sha256:') && (
                    <p>Tags can change. Verify the image digest before relying on a tag.</p>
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
                    <p>
                      {app.upstream} · Requires {app.requirements.join(', ') || 'nothing declared'}
                    </p>
                    <Match catalog={catalog} target={{ app }} />
                  </div>
                ))
              ))}
            <p className="text-body-small text-on-surface-variant">
              A match does not establish GitHub origin, Compose compatibility or host readiness. No
              package was installed.
            </p>
          </TonalSurface>
        )}
      </div>
    </section>
  )
}
