import { PillButton } from '@/shared/ui'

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
