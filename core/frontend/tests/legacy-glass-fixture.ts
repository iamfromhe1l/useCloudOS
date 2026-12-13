import { expect, type Locator } from '@playwright/test'

/** In a synthetic hosted app, simulate a v1 host that has no new glass roles. */
export async function assertOpaqueLegacySurface(host: Locator, selectors: string[]) {
  const result = await host.evaluate((element, targets) => {
    const app = element as HTMLElement
    const shadow = app.shadowRoot!
    const tokens = ['--uc-glass-pane', '--uc-glass-edge']
    const original = tokens.map((token) => app.style.getPropertyValue(token))
    for (const token of tokens) app.style.setProperty(token, 'initial')
    const probe = document.createElement('span')
    probe.style.backgroundColor = 'var(--uc-surface-container, var(--uc-surface))'
    shadow.append(probe)
    try {
      return {
        expected: getComputedStyle(probe).backgroundColor,
        actual: targets.map(
          (selector) => getComputedStyle(shadow.querySelector(selector)!).backgroundColor,
        ),
      }
    } finally {
      probe.remove()
      tokens.forEach((token, i) => {
        if (original[i]) app.style.setProperty(token, original[i]!)
        else app.style.removeProperty(token)
      })
    }
  }, selectors)
  expect(result.expected).not.toBe('rgba(0, 0, 0, 0)')
  expect(result.actual).toEqual(selectors.map(() => result.expected))
  console.log('Legacy semantic surface', JSON.stringify(result))
}
