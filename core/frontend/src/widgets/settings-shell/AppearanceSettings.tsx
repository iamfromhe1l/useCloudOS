import { Suspense } from 'react'

import { ColorSeedSelector } from '@/features/accent-selector'
import { ThemeSwitcher } from '@/features/theme-switcher'
import { useWallpaper, WallpaperSelector } from '@/features/wallpaper'
import { useTheme } from '@/shared/config/theme'
import { ExpressiveSurface, Icon, LoadingState, PillButton } from '@/shared/ui'
import { Switch } from '@/shared/ui/selection'

import { SettingRow } from './SettingRow'
import styles from './Settings.module.css'
export function AppearanceSettings() {
  const theme = useTheme()
  const wallpaper = useWallpaper()
  return (
    <div className={styles.appearance}>
      <h2 className={styles.heading}>Appearance</h2>
      <div className={styles.appearanceLayout}>
        <div className={styles.preview} data-workspace-preview={theme.resolvedMode}>
          {wallpaper.url && (
            <img
              alt="Current desktop wallpaper"
              src={wallpaper.url}
              style={{ objectFit: wallpaper.record.fit === 'fill' ? 'cover' : 'contain' }}
            />
          )}
          <div className={styles.sample} aria-hidden="true">
            <div className={styles.sampleRail}>
              <Icon name="home" />
              <Icon name="folder" />
              <Icon name="settings" />
            </div>
            <div className={styles.sampleBody}>
              <div className={styles.sampleMain}>
                <Icon name="cloud" />
                <span />
                <span />
              </div>
              <div className={styles.sampleSide}>
                <Icon name="hardDrive" />
                <span />
              </div>
            </div>
          </div>
          <div className={styles.caption}>Workspace preview · {theme.resolvedMode}</div>
        </div>
        <ExpressiveSurface shape="callout" tone="neutral" className={styles.themeRow}>
          <h3 className="text-title-medium font-semibold">Theme</h3>
          <ThemeSwitcher />
        </ExpressiveSurface>
        <section className={styles.accent}>
          <h3 className="text-title-medium font-semibold">Accent color</h3>

          <ColorSeedSelector disabled={wallpaper.busy} />
          <SettingRow
            title="Use wallpaper colors"
            description="Extract a source color when the image changes."
          >
            <Switch
              disabled={wallpaper.busy || wallpaper.record.kind === 'none'}
              label="Use wallpaper colors"
              checked={theme.wallpaperThemeEnabled}
              onCheckedChange={(enabled) => void wallpaper.setDynamicColors(enabled)}
            />
          </SettingRow>
        </section>
        <section className={styles.wallpaper}>
          <h3 className="text-title-medium font-semibold">Desktop wallpaper</h3>
          <p className="text-body-small text-on-surface-variant">
            Stored in this browser. Images up to 10 MB and 24 megapixels.
          </p>
          {/* Keep the focused tab mounted and visible while the picker loads. */}
          <Suspense fallback={<LoadingState message="Loading wallpaper controls…" />}>
            <WallpaperSelector />
          </Suspense>
        </section>
      </div>
      <section className={styles.appearanceGroup}>
        <h3 className="text-title-medium font-semibold">Transparency</h3>
        <SettingRow
          title="Reduce transparency"
          description="Use solid dock and control-center surfaces."
        >
          <Switch
            label="Reduce transparency"
            checked={theme.reduceTransparency}
            onCheckedChange={theme.setReduceTransparency}
          />
        </SettingRow>
      </section>
      <div className={styles.footer}>
        <p>Preferences are stored in this browser.</p>
        <PillButton tone="quiet" onClick={theme.resetTheme}>
          Reset theme
        </PillButton>
      </div>
    </div>
  )
}
