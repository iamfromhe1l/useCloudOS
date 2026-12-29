import type { RefObject } from 'react'

import {
  ContainerFilters,
  ContainerSearch,
  ContainerSort,
  type useContainerDiscovery,
} from '@/features/container-discovery'
import { PillButton } from '@/shared/ui'

import styles from './ContainersApp.module.css'

export function DiscoveryBar({
  discovery,
  search,
  sidebar = false,
}: {
  discovery: ReturnType<typeof useContainerDiscovery>
  search: RefObject<HTMLInputElement | null>
  sidebar?: boolean
}) {
  const { conditions, setFilter, setSort, setQuery, hasConditions, reset } = discovery
  const choices = (
    <div className={styles.choices}>
      <ContainerFilters value={conditions.filter} onChange={setFilter} />
      <ContainerSort value={conditions.sort} onChange={setSort} />
    </div>
  )
  return (
    <div className={styles.toolbar}>
      <ContainerSearch
        compact
        value={conditions.query}
        inputRef={search}
        onChange={(value) => {
          setQuery(value)
          if (!value) search.current?.focus()
        }}
      />
      {sidebar ? (
        <details className={styles.options}>
          <summary>
            Filter &amp; sort · {conditions.filter} / {conditions.sort}
          </summary>
          {choices}
        </details>
      ) : (
        choices
      )}
      {hasConditions && (
        <PillButton
          tone="quiet"
          onClick={() => {
            reset()
            search.current?.focus()
          }}
        >
          {sidebar ? 'Reset all' : 'Reset'}
        </PillButton>
      )}
    </div>
  )
}
