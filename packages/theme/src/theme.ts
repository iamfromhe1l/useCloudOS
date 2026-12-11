import { PALETTE_CACHE_PREFIX, readPalette, savePalette } from './cache.js'
export type ThemeMode = 'dark' | 'light' | 'system'
export type ResolvedThemeMode = Exclude<ThemeMode, 'system'>

export const DEFAULT_SEED = '#a7c957'
export const THEME_MODE_KEY = 'usecloudos-theme-mode'
export const THEME_SEED_KEY = 'usecloudos-theme-seed'

const roleNames = {
  primary: 'primary',
  onPrimary: 'on-primary',
  primaryContainer: 'primary-container',
  onPrimaryContainer: 'on-primary-container',
  secondary: 'secondary',
  onSecondary: 'on-secondary',
  secondaryContainer: 'secondary-container',
  onSecondaryContainer: 'on-secondary-container',
  tertiary: 'tertiary',
  onTertiary: 'on-tertiary',
  tertiaryContainer: 'tertiary-container',
  onTertiaryContainer: 'on-tertiary-container',
  error: 'error',
  onError: 'on-error',
  errorContainer: 'error-container',
  onErrorContainer: 'on-error-container',
  surface: 'surface',
  onSurface: 'on-surface',
  surfaceVariant: 'surface-variant',
  onSurfaceVariant: 'on-surface-variant',
  surfaceDim: 'surface-dim',
  surfaceBright: 'surface-bright',
  surfaceContainerLowest: 'surface-container-lowest',
  surfaceContainerLow: 'surface-container-low',
  surfaceContainer: 'surface-container',
  surfaceContainerHigh: 'surface-container-high',
  surfaceContainerHighest: 'surface-container-highest',
  outline: 'outline',
  outlineVariant: 'outline-variant',
  inverseSurface: 'inverse-surface',
  inverseOnSurface: 'inverse-on-surface',
  inversePrimary: 'inverse-primary',
  scrim: 'scrim',
  shadow: 'shadow',
} as const

const semanticSeeds = {
  success: '#55b978',
  warning: '#e8ad48',
  info: '#5aa9e6',
} as const

export type ThemeVariables = Record<string, string>

function normalizeSeed(seed: string) {
  return /^#[0-9a-f]{6}$/i.test(seed) ? seed.toLowerCase() : DEFAULT_SEED
}

type MaterialColorUtilities = typeof import('@material/material-color-utilities')

async function loadMaterialColorUtilities() {
  return import('@material/material-color-utilities')
}

function schemeValues(utilities: MaterialColorUtilities, seed: string, mode: ResolvedThemeMode) {
  const source = utilities.Hct.fromInt(utilities.argbFromHex(seed))
  const dark = mode === 'dark'
  const scheme = new utilities.SchemeTonalSpot(source, dark, 0)
  const values = Object.fromEntries(
    Object.keys(roleNames).map((role) => [role, scheme[role as keyof typeof roleNames]]),
  )

  // Keep the user's seed as the action hue, but give the OS's surrounding
  // surfaces a restrained forest/sage identity in both modes. Harmonisation
  // shifts that identity toward the chosen seed without destroying the neutral
  // hierarchy. HCT tone intervals preserve the Material foreground pairs.
  const forest = utilities.Hct.fromInt(
    utilities.Blend.harmonize(utilities.argbFromHex(dark ? '#24674a' : '#356b4b'), source.toInt()),
  )
  // Dark Moss must read as forest, not as a low-chroma olive/black.
  // Restrict the hue shift so even lime seed does not pull the workspace brown.
  const anchor = utilities.Hct.fromInt(utilities.argbFromHex('#24674a'))
  const delta = ((forest.hue - anchor.hue + 540) % 360) - 180
  const hue = dark ? (anchor.hue + delta / 2 + 360) % 360 : forest.hue
  const neutral = utilities.TonalPalette.fromHueAndChroma(hue, dark ? 15 : 11)
  const sage = utilities.TonalPalette.fromHueAndChroma(hue, dark ? 27 : 23)
  const accent = utilities.TonalPalette.fromHueAndChroma(source.hue, 48)
  const set = (
    palette: ReturnType<typeof utilities.TonalPalette.fromHueAndChroma>,
    roles: Record<string, number>,
  ) => {
    for (const [role, tone] of Object.entries(roles)) values[role] = palette.tone(tone)
  }
  set(
    neutral,
    dark
      ? {
          surface: 15,
          surfaceDim: 13,
          surfaceBright: 32,
          onSurface: 94,
          surfaceContainerLowest: 8,
          surfaceContainerLow: 17,
          surfaceContainer: 22,
          surfaceContainerHigh: 27,
          surfaceContainerHighest: 33,
          inverseSurface: 90,
          inverseOnSurface: 20,
        }
      : {
          surface: 98,
          surfaceDim: 87,
          surfaceBright: 98,
          onSurface: 10,
          surfaceContainerLowest: 100,
          surfaceContainerLow: 96,
          surfaceContainer: 94,
          surfaceContainerHigh: 92,
          surfaceContainerHighest: 89,
          inverseSurface: 20,
          inverseOnSurface: 96,
        },
  )
  set(
    sage,
    dark
      ? {
          secondary: 80,
          onSecondary: 20,
          secondaryContainer: 37,
          onSecondaryContainer: 95,
          surfaceVariant: 32,
          onSurfaceVariant: 85,
          outline: 65,
          outlineVariant: 40,
        }
      : {
          secondary: 40,
          onSecondary: 100,
          secondaryContainer: 90,
          onSecondaryContainer: 24,
          surfaceVariant: 90,
          onSurfaceVariant: 30,
          outline: 48,
          outlineVariant: 78,
        },
  )
  if (dark) {
    // Warm low-chroma ink keeps reading surfaces neutral while actions retain their seed.
    const ink = utilities.TonalPalette.fromHueAndChroma(85, 6)
    set(ink, { onSurface: 96, onSurfaceVariant: 84 })
  }
  set(
    accent,
    dark
      ? {
          primary: 84,
          onPrimary: 18,
          inversePrimary: 40,
        }
      : {
          primary: 38,
          onPrimary: 100,
          primaryContainer: 90,
          onPrimaryContainer: 22,
          inversePrimary: 84,
        },
  )
  if (dark) {
    // App identity/selection containers are softer than the solid action tone.
    // This keeps the seed hue while avoiding a dark olive plate for Moss.
    const softAccent = utilities.TonalPalette.fromHueAndChroma(source.hue, 32)
    set(softAccent, { primaryContainer: 39, onPrimaryContainer: 96 })
  }
  return values
}

function semanticVariables(
  utilities: MaterialColorUtilities,
  sourceSeed: string,
  mode: ResolvedThemeMode,
  name: keyof typeof semanticSeeds,
) {
  const harmonized = utilities.Blend.harmonize(
    utilities.argbFromHex(semanticSeeds[name]),
    utilities.argbFromHex(sourceSeed),
  )
  const scheme = new utilities.SchemeTonalSpot(
    utilities.Hct.fromInt(harmonized),
    mode === 'dark',
    0,
  )
  return {
    [`--uc-${name}`]: utilities.hexFromArgb(scheme.primary),
    [`--uc-on-${name}`]: utilities.hexFromArgb(scheme.onPrimary),
    [`--uc-${name}-container`]: utilities.hexFromArgb(scheme.primaryContainer),
    [`--uc-on-${name}-container`]: utilities.hexFromArgb(scheme.onPrimaryContainer),
  }
}

export async function createThemeVariables(
  rawSeed: string,
  mode: ResolvedThemeMode,
): Promise<ThemeVariables> {
  const seed = normalizeSeed(rawSeed)
  const cacheKey = `${PALETTE_CACHE_PREFIX}:${mode}:${seed}`
  const cached = readPalette(cacheKey)
  if (cached) return cached

  const utilities = await loadMaterialColorUtilities()
  const values = schemeValues(utilities, seed, mode)
  const variables: ThemeVariables = {}
  for (const [sourceName, cssName] of Object.entries(roleNames)) {
    const color = values[sourceName]
    if (typeof color === 'number') variables[`--uc-${cssName}`] = utilities.hexFromArgb(color)
  }

  Object.assign(
    variables,
    semanticVariables(utilities, seed, mode, 'success'),
    semanticVariables(utilities, seed, mode, 'warning'),
    semanticVariables(utilities, seed, mode, 'info'),
  )

  savePalette(cacheKey, variables)
  return variables
}

export function applyThemeVariables(
  element: HTMLElement,
  variables: ThemeVariables,
  mode: ResolvedThemeMode,
  seed: string,
) {
  element.dataset.theme = mode
  element.dataset.themeSeed = normalizeSeed(seed)
  element.style.colorScheme = mode
  for (const [name, value] of Object.entries(variables)) {
    element.style.setProperty(name, value)
  }
}

export function resolveThemeMode(mode: ThemeMode): ResolvedThemeMode {
  if (mode !== 'system') return mode
  if (typeof window === 'undefined') return 'dark'
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}
