import { EmptyState, ErrorState, Icon, TonalSurface } from '@/shared/ui'

import { validateRecipe } from './recipe'

export function RecipePreview({ source }: { source: unknown }) {
  const result = source == null ? null : validateRecipe(source)
  const independent =
    result &&
    'recipe' in result &&
    result.recipe.applications.length > 1 &&
    result.recipe.applications.every((app) => !app.dependencies.length)
  return (
    <section
      aria-label="Catalog recipe preview"
      className="mx-auto max-w-4xl min-w-0 space-y-3 wrap-anywhere"
    >
      <h2 className="sr-only">Catalog recipe preview</h2>
      <p className="text-body-small text-on-surface-variant">
        Read-only metadata. No packages will be downloaded or installed.
      </p>
      {!result ? (
        <EmptyState
          title="No recipe selected"
          message="Select a local catalog recipe to review its declarations."
        />
      ) : 'error' in result ? (
        <ErrorState title="Recipe not available" message={result.error} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-title-medium font-semibold">{result.recipe.title}</h3>
            <span className="text-label-medium text-on-surface-variant">
              {result.recipe.applications.length} proposed{' '}
              {result.recipe.applications.length === 1 ? 'application' : 'applications'} · Format 1
            </span>
          </div>
          <p className="text-body-small">{result.recipe.description}</p>
          {independent && (
            <p className="text-label-medium text-on-surface-variant">No dependencies declared</p>
          )}
          <TonalSurface className="divide-y divide-outline-variant py-0">
            {result.recipe.applications.map((app) => (
              <div
                key={app.id}
                role="group"
                aria-label={app.name}
                className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.5fr)]"
              >
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-shape-control bg-secondary-container text-on-secondary-container">
                    <Icon
                      name={app.id === 'files' ? 'folder' : app.id === 'backup' ? 'backup' : 'apps'}
                      className="size-6"
                    />
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-title-medium font-semibold">{app.name}</h4>
                    <p className="text-body-small text-on-surface-variant">
                      {app.id} · {app.version}
                    </p>
                  </div>
                </div>
                <dl className="text-body-small">
                  <dt className="text-label-medium text-on-surface-variant">Declared upstream</dt>
                  <dd>{app.upstream}</dd>
                  {!independent && (
                    <>
                      <dt className="mt-1 text-label-medium text-on-surface-variant">
                        Dependencies
                      </dt>
                      <dd>{app.dependencies.join(', ') || 'None declared'}</dd>
                    </>
                  )}
                </dl>
                <div>
                  <h5 className="text-label-medium text-on-surface-variant">
                    Requirements · no grants
                  </h5>
                  <ul className="list-disc pl-4 text-body-small">
                    {app.requirements.length ? (
                      app.requirements.map((item, i) => <li key={i}>{item}</li>)
                    ) : (
                      <li>None declared</li>
                    )}
                  </ul>
                </div>
              </div>
            ))}
          </TonalSurface>
          <p className="flex items-start gap-2 text-body-small text-on-surface-variant">
            <Icon name="info" className="size-5 shrink-0" />
            Publisher trust, compatibility and availability have not been verified.
          </p>
        </>
      )}
    </section>
  )
}
