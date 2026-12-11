import { useEffect, useState, type CSSProperties } from 'react'

import { createThemeVariables, useTheme } from '@/shared/config/theme'
import { Icon } from '@/shared/ui'

import styles from './Settings.module.css'

type PreviewColors = Awaited<ReturnType<typeof createThemeVariables>>

/** Small schematic previews of the real generated palettes, not a second theme. */
export function AppearancePreview() {
  const { seed, mode } = useTheme()
  const [palettes, setPalettes] = useState<{
    seed: string
    light: PreviewColors
    dark: PreviewColors
  }>()
  useEffect(() => {
    let current = true
    void Promise.all([createThemeVariables(seed, 'light'), createThemeVariables(seed, 'dark')])
      .then(([light, dark]) => {
        if (current) setPalettes({ seed, light, dark })
      })
      .catch(() => {
        if (current) setPalettes(undefined)
      })
    return () => {
      current = false
    }
  }, [seed])

  const palette = palettes?.seed === seed ? palettes : undefined
  const miniature = (variant: 'light' | 'dark') => (
    <span
      className={styles.miniature}
      data-preview-palette={variant}
      style={palette?.[variant] as CSSProperties | undefined}
    >
      <span className={styles.miniBar} />
      <span className={styles.miniWindow}>
        <span className={styles.miniRail} />
        <span className={styles.miniContent}>
          <span />
          <span />
        </span>
      </span>
      <span className={styles.miniDock} />
    </span>
  )

  return (
    <div role="group" aria-label="Theme preview" className={styles.themePreview}>
      {(['light', 'dark', 'system'] as const).map((variant) => (
        <div
          key={variant}
          className={styles.previewOption}
          data-preview-mode={variant}
          data-selected={mode === variant}
        >
          <span className={styles.previewImage} aria-hidden="true">
            {!palette ? null : variant === 'system' ? (
              <>
                {miniature('light')}
                {miniature('dark')}
              </>
            ) : (
              miniature(variant)
            )}
          </span>
          <span className={styles.previewLabel}>
            {variant === 'light' ? 'Light' : variant === 'dark' ? 'Dark' : 'System'}
            {mode === variant && <Icon name="checkCircle" className="size-5" />}
          </span>
          {mode === variant && <span className="sr-only">Selected</span>}
        </div>
      ))}
    </div>
  )
}
