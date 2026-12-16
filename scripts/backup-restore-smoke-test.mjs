import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { parseArgs, verifyFiles } from './backup-restore-smoke.mjs'

test('requires a single absolute executable path and binary SHA-256', () => {
  const binary = join(tmpdir(), 'restic')
  const sha256 = 'a'.repeat(64)
  const args = ['--restic', binary, '--restic-sha256', sha256]
  assert.deepEqual(parseArgs(args), { binary, sha256 })
  for (const invalid of [
    [],
    args.slice(0, 2),
    ['--restic', 'restic', '--restic-sha256', sha256],
    ['--restic', binary, '--restic-sha256', 'wrong'],
    [...args, '--repo', '/somewhere'],
    [...args, '--restic', binary],
  ]) {
    assert.throws(() => parseArgs(invalid), /Expected --restic/)
  }
})

test('CLI rejects a wrong binary hash before spawning', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'restic-smoke-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const binary = join(root, 'fixture')
  await writeFile(binary, 'opaque bytes', { mode: 0o700 })
  const runner = fileURLToPath(new URL('./backup-restore-smoke.mjs', import.meta.url))
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [runner, '--restic', binary, '--restic-sha256', '0'.repeat(64)],
        { encoding: 'utf8', stdio: 'pipe' },
      ),
    (error) => error.status === 1 && /binary SHA-256 mismatch/.test(error.stderr),
  )
})

test('requires the complete file set and exact binary contents', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'restic-smoke-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const text = Buffer.from('synthetic\n')
  const binary = Buffer.from([0, 255, 31])
  const expected = new Map([
    ['note.txt', text],
    ['nested/sample.bin', binary],
  ])
  await mkdir(join(root, 'nested'))
  await writeFile(join(root, 'note.txt'), text)
  const nested = join(root, 'nested', 'sample.bin')
  await assert.rejects(verifyFiles(root, expected), /file list differs/)
  await writeFile(nested, binary)
  await verifyFiles(root, expected)
  await writeFile(join(root, 'unexpected'), '')
  await assert.rejects(verifyFiles(root, expected), /file list differs/)
  await rm(join(root, 'unexpected'))
  await writeFile(nested, Buffer.from([0, 255, 32]))
  await assert.rejects(verifyFiles(root, expected), /bytes or SHA-256 differ/)
})
