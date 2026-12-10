import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const results = resolve(root, 'test-results')
const output = resolve(root, 'artifacts/control-center-visual-diagnostics')
const viewports = ['compact', 'medium', 'desktop', 'large']
const names = /^control-center(?:-light)?-(actual|expected|diff)\.png$/
const maxBytes = 5 * 1024 * 1024
const require = createRequire(import.meta.url)
const playwright = require('playwright-core/package.json')
const browsers = JSON.parse(
  await readFile(
    resolve(require.resolve('playwright-core/package.json'), '../browsers.json'),
    'utf8',
  ),
)
const common = {
  head: process.env.CONTROL_CENTER_PR_HEAD ?? null,
  checkout: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  run: process.env.GITHUB_RUN_ID ?? null,
  attempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
  renderer: {
    playwright: playwright.version,
    lockedChromium:
      browsers.browsers.find((browser) => browser.name === 'chromium')?.browserVersion ?? null,
    platform: process.platform,
  },
  retry: 0,
}
await mkdir(resolve(root, 'artifacts'), { recursive: true })
await mkdir(output)
const folders = await readdir(results, { withFileTypes: true }).catch((error) => {
  if (error.code === 'ENOENT') return []
  throw error
})
for (const viewport of viewports) {
  const directory = resolve(output, viewport)
  await mkdir(directory)
  const files = []
  for (const folder of folders) {
    // Only Control Center visual-shell results, excluding retry and unrelated traces.
    if (
      !folder.isDirectory() ||
      !folder.name.startsWith('visual-control-center-') ||
      !folder.name.endsWith('-' + viewport)
    )
      continue
    for (const entry of await readdir(resolve(results, folder.name), { withFileTypes: true })) {
      if (!entry.isFile() || !names.test(entry.name)) continue
      const source = resolve(results, folder.name, entry.name)
      if ((await stat(source)).size > maxBytes || files.length >= 6)
        throw new Error('Control Center visual diagnostics exceed the bounded collection size')
      const data = await readFile(source)
      const relative = folder.name + '/' + entry.name
      await mkdir(resolve(directory, folder.name), { recursive: true })
      await writeFile(resolve(directory, relative), data)
      files.push({
        path: relative,
        bytes: data.length,
        sha256: createHash('sha256').update(data).digest('hex'),
      })
    }
  }
  files.sort((a, b) => a.path.localeCompare(b.path))
  await writeFile(
    resolve(directory, 'manifest.json'),
    JSON.stringify({ ...common, viewport, files }, null, 2) + '\n',
  )
  console.log(
    'Control Center visual diagnostics (' +
      viewport +
      '): ' +
      files.length +
      ' PNG files and manifest',
  )
}