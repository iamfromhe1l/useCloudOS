// Only called with the isolated bridge's disposable Shared root.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, symlink, readFile, readdir, lstat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export async function seedUsageTree(root) {
  const tree = join(root, 'Documents')
  await mkdir(tree)
  for (const [name, size] of [
    ['root.bin', 7],
    ['A/deep/first.bin', 60],
    ['B/second.bin', 50],
    ['C/third.bin', 40],
    ['D/fourth.bin', 30],
    ['E/fifth.bin', 20],
    ['F/sixth.bin', 10],
    ['F/.private', 75],
    ['.hidden/inside.bin', 90],
  ]) {
    const file = join(tree, name)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, Buffer.alloc(size, 0x61), { flag: 'wx' })
  }
  await mkdir(join(root, 'Revoked'))
  await mkdir(join(root, 'Unsupported'))
  await symlink('../Documents', join(root, 'Unsupported', 'link'))
  await mkdir(join(root, 'Deep', 'd/'.repeat(35)), { recursive: true })
  const before = await fingerprint(tree)
  return async () => assert.deepEqual(await fingerprint(tree), before)
}

async function fingerprint(path) {
  const stat = await lstat(path, { bigint: true })
  const identity = [stat.ino, stat.mode, stat.ctimeNs, stat.mtimeNs, stat.size]
  if (stat.isFile())
    return [
      ...identity,
      createHash('sha256')
        .update(await readFile(path))
        .digest('hex'),
    ]
  assert(stat.isDirectory())
  const entries = []
  for (const name of (await readdir(path)).sort())
    entries.push([name, await fingerprint(join(path, name))])
  return [...identity, entries]
}

export function checkUsage(result, hidden) {
  assert.deepEqual(result, {
    path: 'Documents',
    hidden,
    complete: true,
    totals: {
      bytes: hidden ? 382 : 217,
      files: hidden ? 9 : 7,
      folders: hidden ? 8 : 7,
      largest: (hidden
        ? [
            ['.hidden', 90],
            ['F', 85],
            ['A', 60],
            ['B', 50],
            ['C', 40],
          ]
        : [
            ['A', 60],
            ['B', 50],
            ['C', 40],
            ['D', 30],
            ['E', 20],
          ]
      ).map(([name, bytes]) => ({ name, bytes })),
    },
  })
}
