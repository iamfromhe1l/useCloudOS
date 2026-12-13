import { type CSSProperties, useEffect, useState } from 'react'

import { createThemeVariables, type ThemeMode, useTheme } from '@/shared/config/theme'
import { SegmentedControl } from '@/shared/ui/selection'

import styles from './ThemeSwitcher.module.css'

type PreviewColors = Awaited<ReturnType<typeof createThemeVariables>>

/** Small schematic previews of the real generated palettes, not a second theme. */
export function ThemeSwitcher() {
  const { seed, mode, resolvedMode, setMode } = useTheme()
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
    <div className="space-y-2">
      <SegmentedControl<ThemeMode>
        label="Color mode"
        value={mode}
        onChange={setMode}
        className={styles.choices}
        options={(['light', 'dark', 'system'] as const).map((variant) => ({
          value: variant,
          label: variant === 'light' ? 'Light' : variant === 'dark' ? 'Dark' : 'System',
          visual: (
            <span className={styles.previewImage}>
              {!palette ? null : variant === 'system' ? (
                <>
                  {miniature('light')}
                  {miniature('dark')}
                </>
              ) : (
                miniature(variant)
              )}
            </span>
          ),
        }))}
      />
      {mode === 'system' && (
        <p className="text-body-small text-on-surface-variant">
          Currently rendered as {resolvedMode}.
        </p>
      )}
    </div>
  )
}
