import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { beforeEach, describe, expect, it } from 'vitest'

import { applyThemeVariables, createThemeVariables, DEFAULT_SEED, resolveThemeMode } from './theme'

describe('theme generation', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.removeAttribute('data-theme-seed')
  })

  it('creates and reuses the complete semantic role map', async () => {
    const first = await createThemeVariables(DEFAULT_SEED, 'dark')
    const second = await createThemeVariables(DEFAULT_SEED, 'dark')

    expect(second).toBe(first)
    expect(first).toMatchObject({
      '--uc-primary': expect.stringMatching(/^#[0-9a-f]{6}$/i),
      '--uc-on-primary': expect.stringMatching(/^#[0-9a-f]{6}$/i),
      '--uc-surface': expect.stringMatching(/^#[0-9a-f]{6}$/i),
      '--uc-surface-container-highest': expect.stringMatching(/^#[0-9a-f]{6}$/i),
      '--uc-outline-variant': expect.stringMatching(/^#[0-9a-f]{6}$/i),
      '--uc-success': expect.stringMatching(/^#[0-9a-f]{6}$/i),
      '--uc-warning': expect.stringMatching(/^#[0-9a-f]{6}$/i),
      '--uc-info': expect.stringMatching(/^#[0-9a-f]{6}$/i),
    })
  })

  it('applies normalized metadata and generated variables to the root', () => {
    applyThemeVariables(document.documentElement, { '--uc-primary': '#ffffff' }, 'light', 'invalid')

    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.dataset.themeSeed).toBe(DEFAULT_SEED)
    expect(document.documentElement.style.getPropertyValue('--uc-primary')).toBe('#ffffff')
    expect(document.documentElement.style.colorScheme).toBe('light')
  })

  it('resolves an explicit mode without consulting the operating system', () => {
    expect(resolveThemeMode('dark')).toBe('dark')
    expect(resolveThemeMode('light')).toBe('light')
  })
  it('derives distinct complete light surfaces instead of retaining dark fallback roles', async () => {
    const dark = await createThemeVariables(DEFAULT_SEED, 'dark')
    const light = await createThemeVariables(DEFAULT_SEED, 'light')
    for (const role of [
      'surface-container-lowest',
      'surface-container-low',
      'surface-container',
      'surface-container-high',
      'surface-container-highest',
    ]) {
      expect(light['--uc-' + role]).toMatch(/^#[0-9a-f]{6}$/i)
      expect(light['--uc-' + role]).not.toBe(dark['--uc-' + role])
    }
  })
})

// Test actual generated sRGB pairs rather than the source HCT tone estimates.
function luminance(hex: string) {
  const channels = [1, 3, 5].map((start) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}
function ratio(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((a, b) => a - b)
  return (high + 0.05) / (low + 0.05)
}

describe('DS3 palette contract', () => {
  it.each([DEFAULT_SEED, '#ab93e8', '#888888', '#da4119'])(
    'preserves text and focus contrast for %s',
    async (seed) => {
      for (const mode of ['dark', 'light'] as const) {
        const values = await createThemeVariables(seed, mode)
        const color = (name: string) => values[`--uc-${name}`]
        for (const role of [
          'primary',
          'secondary',
          'tertiary',
          'error',
          'success',
          'warning',
          'info',
        ]) {
          expect(
            ratio(color(role), color(`on-${role}`)),
            `${mode}: ${role}`,
          ).toBeGreaterThanOrEqual(4.5)
          expect(
            ratio(color(`${role}-container`), color(`on-${role}-container`)),
            `${mode}: ${role}-container`,
          ).toBeGreaterThanOrEqual(4.5)
        }
        for (const surface of [
          'surface',
          'surface-dim',
          'surface-bright',
          'surface-container-lowest',
          'surface-container-low',
          'surface-container',
          'surface-container-high',
          'surface-container-highest',
        ]) {
          expect(
            ratio(color(surface), color('on-surface')),
            `${mode}: ${surface}`,
          ).toBeGreaterThanOrEqual(4.5)
          expect(
            ratio(color(surface), color('on-surface-variant')),
            `${mode}: ${surface} supporting text`,
          ).toBeGreaterThanOrEqual(4.5)
          expect(
            ratio(color(surface), color('primary')),
            `${mode}: ${surface} focus`,
          ).toBeGreaterThanOrEqual(3)
        }
      }
    },
  )

  it('keeps the default dark workspace distinctly forest-toned with visible tonal steps', async () => {
    const values = await createThemeVariables(DEFAULT_SEED, 'dark')
    const levels = [
      'surface-container-lowest',
      'surface',
      'surface-container-low',
      'surface-container',
      'surface-container-high',
      'surface-container-highest',
    ]
    let previous = 0
    for (const level of levels) {
      const color = values[`--uc-${level}`]
      const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16))
      expect(g - r, level).toBeGreaterThanOrEqual(15)
      expect(b, level).toBeGreaterThan(r)
      expect(luminance(color), level).toBeGreaterThan(previous)
      previous = luminance(color)
    }
  })
  it('keeps static default role fallbacks identical to the generated palette', async () => {
    const css = readFileSync(resolve(process.cwd(), 'styles/theme.css'), 'utf8')
    const blocks = css.match(/\{[^}]*\}/g) ?? []
    for (const [index, mode] of ['dark', 'light'].entries()) {
      const values = await createThemeVariables(DEFAULT_SEED, mode as 'dark' | 'light')
      const fallback = Object.fromEntries(
        [...blocks[index].matchAll(/(--uc-[\w-]+): (#[0-9a-f]{6});/g)].map((match) => [
          match[1],
          match[2],
        ]),
      )
      expect(fallback).toEqual(values)
    }
  })
  it('invalidates old computed palettes without touching persisted mode or seed', async () => {
    const seed = '#9d7172'
    localStorage.setItem('usecloudos-theme-mode', 'light')
    localStorage.setItem('usecloudos-theme-seed', seed)
    localStorage.setItem(
      `usecloudos-theme-v2:light:${seed}`,
      JSON.stringify({ '--uc-primary': '#123456' }),
    )
    localStorage.setItem(
      `usecloudos-theme-v3:light:${seed}`,
      JSON.stringify({ '--uc-primary': '#654321' }),
    )
    await createThemeVariables(seed, 'light')
    expect(localStorage.getItem(`usecloudos-theme-v5:light:${seed}`)).not.toBeNull()
    expect(localStorage.getItem(`usecloudos-theme-v3:light:${seed}`)).toBeNull()
    expect(localStorage.getItem(`usecloudos-theme-v2:light:${seed}`)).toBeNull()
    expect(localStorage.getItem('usecloudos-theme-mode')).toBe('light')
    expect(localStorage.getItem('usecloudos-theme-seed')).toBe(seed)
  })
})
