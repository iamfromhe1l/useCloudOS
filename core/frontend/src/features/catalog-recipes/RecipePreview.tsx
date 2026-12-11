import { EmptyState, ErrorState, TonalSurface } from '@/shared/ui'

import { validateRecipe } from './recipe'

export function RecipePreview({ source }: { source: unknown }) {
  const result = source == null ? null : validateRecipe(source)
  return (
    <section aria-label="Catalog recipe preview" className="mx-auto max-w-3xl min-w-0 space-y-4">
      <header>
        <h2 className="text-title-large font-semibold">Catalog recipe preview</h2>
        <p className="mt-1 text-body-small text-on-surface-variant">
          Read-only metadata. No packages will be downloaded or installed.
        </p>
      </header>
      {!result ? (
        <EmptyState
          title="No recipe selected"
          message="Select a local catalog recipe to review its declarations."
        />
      ) : 'error' in result ? (
        <ErrorState title="Recipe not available" message={result.error} />
      ) : (
        <>
          <TonalSurface className="space-y-2">
            <h3 className="text-title-large font-semibold wrap-anywhere">{result.recipe.title}</h3>
            <p className="text-body-medium wrap-anywhere">{result.recipe.description}</p>
            <p className="text-body-small text-on-surface-variant">
              {result.recipe.applications.length} proposed{' '}
              {result.recipe.applications.length === 1 ? 'application' : 'applications'} · Format 1
            </p>
          </TonalSurface>
          <p className="text-body-small text-on-surface-variant">
            Upstream names and versions are declarations only. Publisher trust, compatibility and
            availability have not been verified. Requirements are informational, not granted access.
          </p>
          <TonalSurface className="divide-y divide-outline-variant py-0">
            {result.recipe.applications.map((app) => (
              <div key={app.id} className="space-y-3 py-4" role="group" aria-label={app.name}>
                <div className="min-w-0">
                  <h3 className="text-title-medium font-semibold wrap-anywhere">{app.name}</h3>
                  <p className="text-body-small wrap-anywhere text-on-surface-variant">
                    {app.id} · {app.version}
                  </p>
                </div>
                <dl className="grid gap-3 text-body-medium sm:grid-cols-2">
                  <div>
                    <dt className="text-label-medium text-on-surface-variant">Declared upstream</dt>
                    <dd className="wrap-anywhere">{app.upstream}</dd>
                  </div>
                  <div>
                    <dt className="text-label-medium text-on-surface-variant">Dependencies</dt>
                    <dd className="wrap-anywhere">
                      {app.dependencies.length ? app.dependencies.join(', ') : 'None declared'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-label-medium text-on-surface-variant">Requirements</dt>
                    <dd>
                      {app.requirements.length ? (
                        <ul className="list-disc space-y-1 pl-5">
                          {app.requirements.map((requirement, index) => (
                            <li key={index} className="wrap-anywhere">
                              {requirement}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        'None declared'
                      )}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </TonalSurface>
        </>
      )}
    </section>
  )
}
