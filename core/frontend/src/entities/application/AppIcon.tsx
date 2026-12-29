import { cn, Icon } from '@/shared/ui'

import styles from './AppIcon.module.css'
import type { Application } from './registry'
export function AppIcon({
  application,
  size = 'list',
  className,
}: {
  application: Application | Pick<Application, 'icon' | 'colorRole' | 'iconURL'>
  size?: 'compact' | 'dock' | 'window' | 'list' | 'launcher' | 'featured' | 'widget'
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      data-size={size}
      className={cn(styles.icon, styles[application.colorRole], className)}
    >
      {application.iconURL ? (
        <img src={application.iconURL} alt="" className={styles.glyph} loading="lazy" />
      ) : (
        <Icon name={application.icon} className={styles.glyph} />
      )}
    </span>
  )
}
