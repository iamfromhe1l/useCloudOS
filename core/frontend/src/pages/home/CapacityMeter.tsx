import { formatBytes } from '@/shared/lib'

import styles from './HomeOverview.module.css'

export function CapacityMeter({ available, total }: { available: number; total: number }) {
  const ratio = (100 * available) / total
  const percent = Math.round(ratio)
  return (
    <div
      className={styles.capacity}
      role="meter"
      aria-label="Available data storage"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={formatBytes(available) + ' available'}
    >
      <svg
        className={styles.capacityShape}
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M50 5 C63 5 66 15 77 17 S95 30 92 43 S96 58 88 72 S70 86 60 92 S39 94 29 85 S9 78 8 64 S2 44 12 30 S27 16 36 9 S44 5 50 5Z" />
      </svg>
      <svg className={styles.capacityRing} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
        <circle cx="24" cy="24" r="19" className={styles.track} />
        <circle cx="24" cy="24" r="19" pathLength="100" strokeDasharray={`${ratio} 100`} />
      </svg>
      <span aria-hidden="true">{percent}%</span>
    </div>
  )
}
