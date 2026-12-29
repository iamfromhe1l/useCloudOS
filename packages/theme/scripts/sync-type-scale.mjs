import { readFileSync, writeFileSync } from 'node:fs'

// Both public stylesheets must also work as standalone <link> resources.
const source = new URL('../styles/typography.css', import.meta.url)
const target = new URL('../styles/tokens.css', import.meta.url)
const fonts = readFileSync(source, 'utf8')
const scale = fonts.slice(0, fonts.indexOf('}') + 1)
const tokens = readFileSync(target, 'utf8')
const start = tokens.indexOf('@theme inline {')
if (start < 0 || !scale.includes('--type-label-sm-line:'))
  throw new Error('Missing type scale or Tailwind mapping')
writeFileSync(
  target,
  '/* Generated from typography.css by scripts/sync-type-scale.mjs */\n' +
    scale +
    '\n\n' +
    tokens.slice(start),
)
