import type { ReactNode } from 'react'

import { Icon, OverflowText, StatusChip } from '@/shared/ui'

import styles from './ContainerItem.module.css'
import { containerStatusTone } from './state'
import type { ContainerSummary } from './types'
export function ContainerItem({
  container,
  actions,
  saved = false,
}: {
  container: ContainerSummary
  saved?: boolean
  actions?: ReactNode
}) {
  const name = container.name || container.id.slice(0, 12)
  return (
    // tabIndex -1 keeps the row out of the tab order but lets the list restore
    // focus to the activated container after returning from details.
    <article
      className={styles.item}
      data-saved={saved}
      data-container-id={container.id}
      tabIndex={-1}
    >
      <span className={styles.icon}>
        <Icon name="deployedCode" className="size-6" />
      </span>

      <h2>
        <OverflowText text={name} />
      </h2>
      <StatusChip
        className={styles.state}
        tone={saved ? 'neutral' : containerStatusTone(container.state)}
      >
        {container.state || 'Unknown'}
      </StatusChip>
      <p className={styles.image}>
        <OverflowText text={container.image} />
      </p>
      <div className={styles.foot}>
        <p className={styles.meta}>{container.status}</p>
        <div className={styles.actions}>{actions}</div>
      </div>
    </article>
  )
}
