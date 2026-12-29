import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { expect, it } from 'vitest'

function stylesheet(name: string) {
  return readFileSync(resolve(process.cwd(), 'styles', name + '.css'), 'utf8')
}

it('keeps all fifteen semantic roles aligned across CSS and Tailwind', () => {
  const fonts = stylesheet('typography')
  const scale = fonts.slice(0, fonts.indexOf('}') + 1)
  const utilities = stylesheet('tokens')
  expect(utilities).toContain(scale)
  for (const css of [stylesheet('theme'), utilities, fonts]) expect(css).not.toMatch(/@import/i)
  for (const family of ['display', 'headline', 'title', 'body', 'label']) {
    for (const [size, key] of Object.entries({ large: 'lg', medium: 'md', small: 'sm' })) {
      const token = '--type-' + family + '-' + key
      const utility = '--text-' + family + '-' + size
      expect(scale).toContain(token + '-size:')
      expect(scale).toContain(token + '-line:')
      expect(utilities).toContain(utility + ': var(' + token + '-size)')
      expect(utilities).toContain(utility + '--line-height: var(' + token + '-line)')
      const shorthand = fonts.split('\n').find((line) => line.trim().startsWith(token + ':'))
      if (token === '--type-label-lg') {
        expect(scale).toContain('--type-label-lg-line: 1.35;')
        expect(shorthand?.trim()).toBe(
          '--type-label-lg: 600 var(--type-label-lg-size)/1.4 var(--font-sans);',
        )
      } else {
        expect(shorthand).toContain('var(' + token + '-size)/var(' + token + '-line)')
      }
    }
  }
})
