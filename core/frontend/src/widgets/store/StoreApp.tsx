import { DropdownMenu, MenuContent, menuItemClass } from '@usecloud/ui/overlays'
import { useEffect, useRef, useState } from 'react'

import { AppWindow, useApplicationRegistry, useCatalog } from '@/entities/application'
import { InstallApp } from '@/features/install-app'
import { EmptyState, ErrorState, Icon, PillButton, Skeleton } from '@/shared/ui'

import { selectCatalog } from './catalog-discovery'
import { CatalogCard } from './CatalogCard'
import { CatalogDetail } from './CatalogDetail'

export function StoreApp() {
  const catalog = useCatalog()
  const registry = useApplicationRegistry()
  const [search, setSearch] = useState('')
  const [installedOnly, setInstalledOnly] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [sideload, setSideload] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const restoreFocus = useRef<string | null>(null)
  const apps = catalog.data?.applications ?? []
  const installedIds = installedOnly
    ? new Set(registry.data?.applications.map((app) => app.manifest.metadata.id))
    : undefined
  const { featured, results } = selectCatalog(apps, search, installedIds)
  const filtered = search.trim().length > 0
  const awaitingRegistry = installedOnly && !registry.data
  const showResults = !awaitingRegistry && !!catalog.data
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
  return (
    <AppWindow appId="store">
      {detail ? (
        <CatalogDetail candidate={detail} back={backToCatalog} />
      ) : (
        <div ref={rootRef} className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
          <header className="flex flex-wrap items-center gap-3">
            <div className="mr-auto">
              <h2 className="text-title-large font-semibold">Discover your cloud</h2>
              <p className="mt-1 text-body-small text-on-surface-variant">
                Useful applications. Running on your terms.
              </p>
            </div>
            <label className="flex min-h-11 min-w-0 items-center gap-2 rounded-full bg-surface-container-high px-4 focus-within:ring-2 focus-within:ring-primary">
              <Icon name="search" className="size-5" />
              <input
                ref={searchRef}
                aria-label="Search applications"
                placeholder="Search applications"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-44 min-w-0 bg-transparent text-body-medium outline-none"
              />
            </label>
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
          <div role="group" aria-label="Filter catalog" className="flex flex-wrap gap-2">
            <PillButton
              tone={installedOnly ? 'quiet' : 'primary'}
              aria-pressed={!installedOnly}
              onClick={() => setInstalledOnly(false)}
            >
              All apps
            </PillButton>
            <PillButton
              tone={installedOnly ? 'primary' : 'quiet'}
              aria-pressed={installedOnly}
              onClick={() => setInstalledOnly(true)}
            >
              Installed
            </PillButton>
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
              message="Catalog unavailable. Installed applications remain usable."
              action={<PillButton onClick={() => catalog.refetch()}>Retry</PillButton>}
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
                <PillButton disabled={registry.isFetching} onClick={() => registry.refetch()}>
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
          {showResults && !featured && results.length === 0 && (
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
