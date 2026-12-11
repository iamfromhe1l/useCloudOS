import { DropdownMenu, MenuContent, menuItemClass } from '@usecloud/ui/overlays'
import { useEffect, useRef, useState } from 'react'

import { AppWindow, useApplicationRegistry, useCatalog } from '@/entities/application'
import { InstallApp } from '@/features/install-app'
import { EmptyState, ErrorState, Icon, PillButton, Skeleton } from '@/shared/ui'

import { describeNoResults, describeResultCount } from './catalog-count'
import { selectCatalog } from './catalog-discovery'
import { CatalogCard } from './CatalogCard'
import { CatalogDetail } from './CatalogDetail'
import { CatalogFilters } from './CatalogFilters'
import { CatalogSearch } from './CatalogSearch'
import { type SetupPlan, StoreProfileView } from './StoreProfileView'
import { StoreRecipesView } from './StoreRecipesView'
import { useRetrySearchFocus } from './use-retry-search-focus'

export function StoreApp() {
  const catalog = useCatalog()
  const registry = useApplicationRegistry()
  const [search, setSearch] = useState('')
  const [installedOnly, setInstalledOnly] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [sideload, setSideload] = useState(false)
  const [localView, setLocalView] = useState<'recipes' | 'profiles' | null>(null)
  const [plan, setPlan] = useState<SetupPlan>({ profileId: '', selected: [], reviewing: false })
  const recipesRef = useRef<HTMLButtonElement>(null)
  const profilesRef = useRef<HTMLButtonElement>(null)
  const restoreLocalFocus = useRef<'recipes' | 'profiles' | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const restoreFocus = useRef<string | null>(null)
  const catalogRetry = useRetrySearchFocus(catalog.isError, catalog.refetch, searchRef)
  const registryRetry = useRetrySearchFocus(registry.isError, registry.refetch, searchRef)
  const apps = catalog.data?.applications ?? []
  const installedIds = installedOnly
    ? new Set(registry.data?.applications.map((app) => app.manifest.metadata.id))
    : undefined
  const { featured, results } = selectCatalog(apps, search, installedIds)
  const filtered = search.trim().length > 0
  const visibleCount = results.length + (featured ? 1 : 0)
  const awaitingRegistry = installedOnly && !registry.data
  const showResults = !awaitingRegistry && !!catalog.data
  // A failed refresh leaves stale data on screen; the status must not assert it as current.
  // Zero matches keep the live region mounted so the empty result is announced, not just shown.
  const showStatus = showResults && !catalog.isError && !(installedOnly && registry.isError)
  const detail = apps.find((a) => a.manifest.metadata.id === selected)
  useEffect(() => {
    if (restoreFocus.current === null) return
    const id = restoreFocus.current
    restoreFocus.current = null
    const root = rootRef.current
    if (!root) return
    const card = Array.from(root.querySelectorAll<HTMLElement>('[data-catalog-app]')).find(
      (el) => el.dataset.catalogApp === id,
    )
    const target =
      card?.querySelector<HTMLButtonElement>('[data-catalog-details]') ?? searchRef.current
    target?.focus()
  }, [selected])
  const backToCatalog = () => {
    restoreFocus.current = selected
    setSelected(null)
  }
  useEffect(() => {
    const previous = restoreLocalFocus.current
    if (localView || !previous) return
    restoreLocalFocus.current = null
    const target = previous === 'recipes' ? recipesRef : profilesRef
    target.current?.focus()
  }, [localView])
  const openLocalView = (view: 'recipes' | 'profiles') => {
    catalogRetry.cancel()
    registryRetry.cancel()
    setLocalView(view)
  }
  const backFromLocalView = () => {
    restoreLocalFocus.current = localView
    setLocalView(null)
  }
  return (
    <AppWindow appId="store">
      {localView === 'recipes' ? (
        <StoreRecipesView back={backFromLocalView} />
      ) : localView === 'profiles' ? (
        <StoreProfileView back={backFromLocalView} plan={plan} setPlan={setPlan} />
      ) : detail ? (
        <CatalogDetail candidate={detail} back={backToCatalog} />
      ) : (
        <div ref={rootRef} className="@container/catalog mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
          <header className="flex flex-wrap items-center gap-3">
            <div className="mr-auto">
              <h2 className="text-title-large font-semibold">Discover your cloud</h2>
              <p className="mt-1 text-body-small text-on-surface-variant">
                Useful applications. Running on your terms.
              </p>
            </div>
            <CatalogSearch value={search} onChange={setSearch} inputRef={searchRef} />
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <PillButton iconOnly tone="quiet" aria-label="Store options">
                  <Icon name="moreHoriz" className="size-5" />
                </PillButton>
              </DropdownMenu.Trigger>
              <MenuContent align="end">
                <DropdownMenu.Item
                  className={menuItemClass}
                  onSelect={() => setSideload(!sideload)}
                >
                  Install from .usecloud file
                </DropdownMenu.Item>
              </MenuContent>
            </DropdownMenu.Root>
          </header>
          <div className="flex flex-wrap items-center gap-2">
            <CatalogFilters installedOnly={installedOnly} onChange={setInstalledOnly} />
            <PillButton ref={recipesRef} tone="neutral" onClick={() => openLocalView('recipes')}>
              Recipes
            </PillButton>
            <PillButton ref={profilesRef} tone="neutral" onClick={() => openLocalView('profiles')}>
              Setup profiles
            </PillButton>
            {showStatus && (
              <p
                role="status"
                data-catalog-count
                className="ml-auto min-w-0 text-body-small [overflow-wrap:anywhere] text-on-surface-variant"
              >
                {visibleCount > 0
                  ? describeResultCount(visibleCount, search, installedOnly)
                  : describeNoResults(search, installedOnly)}
              </p>
            )}
          </div>
          {sideload && (
            <section className="rounded-shape-medium border border-outline-variant p-4">
              <p className="mb-3 text-body-small text-on-surface-variant">
                Advanced: install a package from a publisher you trust.
              </p>
              <InstallApp />
            </section>
          )}
          {catalog.isPending && (
            <div role="status" aria-label="Loading catalog" className="space-y-4">
              <Skeleton className="h-64" />
              <div className="grid grid-cols-2 gap-4">
                <Skeleton className="h-40" />
                <Skeleton className="h-40" />
              </div>
            </div>
          )}
          {catalog.isError && (
            <ErrorState
              title={catalog.data ? 'Could not refresh the catalog' : 'Unable to load'}
              message={
                catalog.data
                  ? 'Showing last known results.'
                  : 'Catalog unavailable. Installed applications remain usable.'
              }
              action={
                <PillButton disabled={catalog.isFetching} onClick={catalogRetry.retry}>
                  {catalog.isFetching ? 'Retrying…' : 'Retry'}
                </PillButton>
              }
            />
          )}
          {awaitingRegistry && registry.isPending && (
            <div role="status" aria-label="Loading installed applications">
              <Skeleton className="h-40" />
            </div>
          )}
          {installedOnly && registry.isError && (
            <ErrorState
              title={
                registry.data ? 'Could not refresh installed apps' : 'Installed apps unavailable'
              }
              message={
                registry.data ? 'Showing last known results.' : 'You can still browse all apps.'
              }
              action={
                <PillButton disabled={registry.isFetching} onClick={registryRetry.retry}>
                  {registry.isFetching ? 'Retrying…' : 'Retry installed apps'}
                </PillButton>
              }
            />
          )}
          {showResults && featured && (
            <CatalogCard
              candidate={featured}
              showDetails={() => setSelected(featured.manifest.metadata.id)}
              featured
            />
          )}
          {showResults && !showStatus && visibleCount === 0 && (
            <EmptyState
              title={
                filtered ? 'No matches in last known results' : 'No apps in last known results'
              }
              message={
                catalog.isError && installedOnly && registry.isError
                  ? 'Current results are unknown. Retry both unavailable lists above before deciding an app is missing.'
                  : 'Current results are unknown. Retry the unavailable list above before deciding an app is missing.'
              }
            />
          )}
          {showStatus && !featured && results.length === 0 && (
            <EmptyState
              title={
                filtered
                  ? 'No matching applications'
                  : installedOnly
                    ? 'No installed applications in the catalog'
                    : 'Local catalog is empty'
              }
              message={
                filtered
                  ? 'Try another name, description, or author.'
                  : installedOnly
                    ? 'See Settings for installed apps that are not in the catalog.'
                    : 'Your installed applications are still available from Home.'
              }
            />
          )}
          {showResults && results.length > 0 && (
            <section>
              <h3 className="mb-4 text-title-medium font-semibold">
                {filtered
                  ? 'Search results'
                  : installedOnly
                    ? 'Installed apps in the catalog'
                    : 'For your personal cloud'}
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
                {results.map((candidate) => (
                  <CatalogCard
                    key={candidate.manifest.metadata.id}
                    candidate={candidate}
                    showDetails={() => setSelected(candidate.manifest.metadata.id)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </AppWindow>
  )
}
