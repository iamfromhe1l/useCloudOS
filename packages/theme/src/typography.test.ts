import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { expect, it } from 'vitest'

function stylesheet(name: string) {
  return readFileSync(resolve(process.cwd(), 'styles', name + '.css'), 'utf8')
}

it('keeps all fifteen semantic roles aligned across CSS and Tailwind', () => {
  const scale = stylesheet('type-scale')
  const utilities = stylesheet('tokens')
  const fonts = stylesheet('typography')
  for (const family of ['display', 'headline', 'title', 'body', 'label']) {
    for (const [size, key] of Object.entries({ large: 'lg', medium: 'md', small: 'sm' })) {
      const token = '--type-' + family + '-' + key
      const utility = '--text-' + family + '-' + size
      expect(scale).toContain(token + '-size:')
      expect(scale).toContain(token + '-line:')
      expect(utilities).toContain(utility + ': var(' + token + '-size)')
      expect(utilities).toContain(utility + '--line-height: var(' + token + '-line)')
      const shorthand = fonts.split('\n').find((line) => line.trim().startsWith(token + ':'))
      expect(shorthand).toContain('var(' + token + '-size)/var(' + token + '-line)')
    }
  }
})
