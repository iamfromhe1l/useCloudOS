import type { RefObject } from 'react'

import { ActionGroup, PillButton } from '@/shared/ui'

import { describeNoResults, describeResultCount } from './catalog-count'
import styles from './CatalogFilters.module.css'

export function CatalogFilters({
  installedOnly,
  onChange,
}: {
  installedOnly: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <ActionGroup aria-label="Filter catalog" className={styles.filters + ' p-1'}>
      <PillButton
        className="px-3"
        tone={installedOnly ? 'quiet' : 'primary'}
        aria-pressed={!installedOnly}
        onClick={() => onChange(false)}
      >
        All apps
      </PillButton>
      <PillButton
        className="px-3"
        tone={installedOnly ? 'primary' : 'quiet'}
        aria-pressed={installedOnly}
        onClick={() => onChange(true)}
      >
        Installed
      </PillButton>
    </ActionGroup>
  )
}

export function CatalogResultCount({
  visible,
  count,
  search,
  installedOnly,
}: {
  visible: boolean
  count: number
  search: string
  installedOnly: boolean
}) {
  if (!visible) return null
  return (
    <p
      role="status"
      data-catalog-count
      className="ml-auto min-w-0 px-1 text-body-small [overflow-wrap:anywhere] text-on-surface-variant"
    >
      {count > 0
        ? describeResultCount(count, search, installedOnly)
        : describeNoResults(search, installedOnly)}
    </p>
  )
}

export function CatalogLinks({
  recipesRef,
  profilesRef,
  recipes,
  profiles,
}: {
  recipesRef: RefObject<HTMLButtonElement | null>
  profilesRef: RefObject<HTMLButtonElement | null>
  recipes: () => void
  profiles: () => void
}) {
  return (
    <div className="flex max-w-full flex-wrap items-center gap-1">
      <PillButton ref={recipesRef} tone="quiet" onClick={recipes}>
        Recipes
      </PillButton>
      <PillButton ref={profilesRef} tone="quiet" onClick={profiles}>
        Setup profiles
      </PillButton>
    </div>
  )
}
