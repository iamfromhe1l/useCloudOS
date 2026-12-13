import { PillButton } from '@/shared/ui'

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
    <div
      role="group"
      aria-label="Filter catalog"
      className={styles.filters + ' flex flex-wrap gap-2'}
    >
      <PillButton
        tone={installedOnly ? 'quiet' : 'primary'}
        aria-pressed={!installedOnly}
        onClick={() => onChange(false)}
      >
        All apps
      </PillButton>
      <PillButton
        tone={installedOnly ? 'primary' : 'quiet'}
        aria-pressed={installedOnly}
        onClick={() => onChange(true)}
      >
        Installed
      </PillButton>
    </div>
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
      className="ml-auto min-w-0 text-body-small [overflow-wrap:anywhere] text-on-surface-variant"
    >
      {count > 0
        ? describeResultCount(count, search, installedOnly)
        : describeNoResults(search, installedOnly)}
    </p>
  )
}
