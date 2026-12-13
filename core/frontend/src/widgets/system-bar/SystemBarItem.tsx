import type { PropsWithChildren } from 'react'

import styles from './SystemBar.module.css'
export function SystemBarSection({ children }: PropsWithChildren) {
  return <div className={styles.section}>{children}</div>
}
export function SystemBarItem({ children }: PropsWithChildren) {
  return <span className={styles.item}>{children}</span>
}
