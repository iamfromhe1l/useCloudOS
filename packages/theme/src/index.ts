export * from './theme.js'
export const HOST_THEME_VERSION = 1 as const
export const shape = {
  xs: 6,
  small: 8,
  medium: 12,
  large: 20,
  extraLarge: 28,
  window: 28,
  windowGap: 8,
  windowInner: 20,
  panel: 20,
  panelGap: 8,
  panelInner: 12,
  control: 12,
  row: 8,
  overlay: 28,
  overlayInner: 20,
  shell: 20,
  shellInner: 12,
  full: 999,
} as const
export const motion = { short: 120, fast: 120, standard: 180, enter: 220, reduced: 0 } as const
