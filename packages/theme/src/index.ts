export * from './theme.js'
export const HOST_THEME_VERSION = 1 as const
export const shape = {
  xs: 6,
  small: 8,
  medium: 12,
  large: 20,
  extraLarge: 28,
  window: 28,
  full: 999,
} as const
export const motion = { short: 120, fast: 120, standard: 180, enter: 220, reduced: 0 } as const
