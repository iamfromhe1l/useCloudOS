import { expect, type Locator } from '@playwright/test'

/** Verify the primary plane owns the body, not a second wrapper in each app. */
export async function assertBodySurface(body: Locator) {
  const surface = await body.evaluate((element) => {
    const plane = element.parentElement!
    const css = getComputedStyle(plane)
    const probe = document.createElement('span')
    probe.style.backgroundColor = 'var(--uc-surface-container-lowest, var(--uc-surface))'
    plane.append(probe)
    try {
      return {
        background: css.backgroundColor,
        expected: getComputedStyle(probe).backgroundColor,
        childBackground: getComputedStyle(element).backgroundColor,
        radius: parseFloat(css.borderTopLeftRadius),
        blur: css.backdropFilter,
      }
    } finally {
      probe.remove()
    }
  })
  expect(surface.background).toBe(surface.expected)
  expect(surface.background).not.toBe('rgba(0, 0, 0, 0)')
  expect(surface.childBackground).toBe('rgba(0, 0, 0, 0)')
  expect(surface.radius).toBeGreaterThanOrEqual(16)
  expect(surface.blur).toBe('none')
  console.log('Primary body surface', JSON.stringify(surface))
}
