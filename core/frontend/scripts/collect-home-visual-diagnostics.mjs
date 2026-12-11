import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const results = resolve(root, 'test-results')
const viewport = process.argv[2]
if (!['compact', 'medium', 'desktop', 'large'].includes(viewport)) {
  throw new Error('Expected a known Home viewport')
}
const output = resolve(root, 'artifacts/home-visual-diagnostics', viewport)
const names =
  /^(home-(?:friendly|details|clean|unavailable|cached)-(?:light|dark)|home-long-values)-(actual|expected|diff)\.png$/
const files = []
const maxFiles = 34 // Existing 11 comparisons plus one supplemental Kernel PNG.
const maxBytes = 5 * 1024 * 1024
await mkdir(resolve(root, 'artifacts/home-visual-diagnostics'), { recursive: true })
await mkdir(output)

// Only the selected viewport, first-attempt screenshot outputs from the ordinary Home fixtures.
for (const folder of await readdir(results, { withFileTypes: true }).catch((error) => {
  if (error.code === 'ENOENT') return []
  throw error
})) {
  if (!folder.isDirectory() || !folder.name.endsWith('-' + viewport)) continue
  if (!folder.name.startsWith('home-friendly-ux-') && !folder.name.startsWith('overflow-')) continue
  for (const entry of await readdir(resolve(results, folder.name), { withFileTypes: true })) {
    const kernel =
      folder.name === 'overflow-very-long-system-strings-' + viewport &&
      entry.name === 'home-long-kernel.png'
    if (!entry.isFile() || (!names.test(entry.name) && !kernel)) continue
    const source = resolve(results, folder.name, entry.name)
    if ((await stat(source)).size > maxBytes || files.length >= maxFiles) {
      throw new Error('Home screenshot diagnostics exceed the bounded collection size')
    }
    const relative = folder.name + '/' + entry.name
    await mkdir(resolve(output, folder.name), { recursive: true })
    await copyFile(source, resolve(output, relative))
    const bytes = await readFile(source)
    files.push({
      path: relative,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    })
  }
}
files.sort((a, b) => a.path.localeCompare(b.path))
const require = createRequire(import.meta.url)
const playwright = require('playwright-core/package.json')
const browsers = JSON.parse(
  await readFile(
    resolve(require.resolve('playwright-core/package.json'), '../browsers.json'),
    'utf8',
  ),
)
const manifest = {
  renderer: {
    playwright: playwright.version,
    lockedChromium:
      browsers.browsers.find((browser) => browser.name === 'chromium')?.browserVersion ?? null,
    platform: process.platform,
  },
  head: process.env.HOME_PR_HEAD ?? null,
  checkout: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  run: process.env.GITHUB_RUN_ID ?? null,
  attempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
  viewport,
  retry: 0,
  files,
}
await writeFile(resolve(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(
  'Home visual diagnostics (' + viewport + '): ' + files.length + ' PNG files and manifest',
)
