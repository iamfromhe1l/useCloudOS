// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { expect, test } from 'vitest'

test('Core initial JS accepts 179200 gzip bytes including static imports and rejects one more', () => {
  const root = mkdtempSync(join(tmpdir(), 'core-budget-'))
  try {
    mkdirSync(join(root, 'scripts'))
    mkdirSync(join(root, 'dist/.vite'), { recursive: true })
    mkdirSync(join(root, 'dist/assets'))
    const script = join(root, 'scripts/check-bundle-budget.mjs')
    copyFileSync(new URL('./check-bundle-budget.mjs', import.meta.url), script)
    writeFileSync(
      join(root, 'dist/.vite/manifest.json'),
      JSON.stringify({
        entry: { isEntry: true, file: 'assets/main.js', imports: ['shared'] },
        shared: { file: 'assets/shared.js' },
      }),
    )

    // Deterministic incompressible fixture. Measure actual gzip overhead for this Node version.
    let seed = 12345
    const data = Buffer.alloc(90000)
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      data[i] = seed >>> 24
    }
    const overhead = gzipSync(data).length - data.length
    const chunk = (size) => {
      const bytes = data.subarray(0, size - overhead)
      expect(gzipSync(bytes).length).toBe(size)
      return bytes
    }
    writeFileSync(join(root, 'dist/assets/main.js'), chunk(89600))
    for (const extra of [0, 1]) {
      writeFileSync(join(root, 'dist/assets/shared.js'), chunk(89600 + extra))
      const result = spawnSync(process.execPath, [script], { encoding: 'utf8' })
      expect(result.status).toBe(extra)
      if (extra) expect(result.stderr).toContain('initialJS exceeds its bundle budget')
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
