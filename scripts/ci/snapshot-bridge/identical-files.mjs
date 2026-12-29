// Only seed the bridge's disposable synthetic Shared root.
import assert from 'node:assert/strict'
import { link, lstat, mkdir, readdir, readFile, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

const folder = 'Albums'
const sample = 'QA-ALPHA'

export async function seedIdenticalFiles(root) {
  const tree = join(root, folder)
  await mkdir(tree)
  for (const name of ['North', 'South', '.hidden']) await mkdir(join(tree, name))
  for (const [name, bytes] of [
    ['North/снимок', sample],
    ['South/снимок', sample],
    ['copy', sample],
    ['different', 'QA-OMEGA'],
    ['unique', sample + '!'],
    ['one', 'xyz'],
    ['South/two', 'xyz'],
    ['empty1', ''],
    ['empty2', ''],
    ['.hidden/third', 'xyz'],
    ['.upload-secret', sample],
  ])
    await writeFile(join(tree, name), bytes, { flag: 'wx' })

  const outside = join(root, 'Outside')
  await mkdir(outside)
  await writeFile(join(outside, 'other'), sample, { flag: 'wx' })
  const aliases = join(root, 'Aliases')
  await mkdir(aliases)
  await link(join(outside, 'other'), join(aliases, 'alias'))
  const links = join(root, 'Links')
  await mkdir(links)
  await symlink('../Outside', join(links, 'escape'))
  const dirs = [tree, outside, aliases, links]
  const snapshot = () => Promise.all(dirs.map(identity))
  const before = await snapshot()
  return async () => assert(isDeepStrictEqual(before, await snapshot()), 'Synthetic source changed')
}

export async function identity(path) {
  const s = await lstat(path, { bigint: true })
  const stamp = [s.ino, s.mode, s.nlink, s.size, s.ctimeNs, s.mtimeNs]
  if (s.isFile()) return [...stamp, await readFile(path)]
  if (s.isDirectory()) {
    for (const name of (await readdir(path)).sort())
      stamp.push([name, await identity(join(path, name))])
  }
  return stamp
}

// Order is not part of the wire contract. Never print an unexpected payload.
export function checkIdenticalFiles(result, hidden) {
  const paths = ['Albums/one', 'Albums/South/two']
  if (hidden) paths.push('Albums/.hidden/third')
  const expected = {
    path: folder,
    hidden,
    complete: true,
    totals: {
      files: hidden ? 10 : 9,
      duplicateBytes: hidden ? 22 : 19,
      groups: [
        { size: 3, paths: paths.sort() },
        { size: 8, paths: ['Albums/North/снимок', 'Albums/South/снимок', 'Albums/copy'] },
      ],
    },
  }
  const actual = structuredClone(result)
  assert(Array.isArray(actual?.totals?.groups))
  for (const g of actual.totals.groups) {
    assert(Array.isArray(g?.paths) && g.paths.every((p) => typeof p === 'string'))
    g.paths.sort()
  }
  actual.totals.groups.sort((a, b) => a.size - b.size)
  assert(isDeepStrictEqual(actual, expected), 'Unexpected identical file result')
}

export function checkIncomplete(result, path, reason) {
  assert(
    isDeepStrictEqual(result, { path, hidden: false, complete: false, reason }),
    'Unexpected partial result',
  )
}

// Inspect the raw protected response before any browser-side projection.
export function checkDeniedScan(status, expectedStatus, body, headers) {
  assert([401, 403, 404].includes(expectedStatus) && status === expectedStatus)
  const privateData = /Albums|снимок|QA-ALPHA|QA-OMEGA|duplicateBytes|totals|groups|[a-f0-9]{64}/i
  assert(
    !privateData.test(body) && !privateData.test(JSON.stringify(headers)),
    'Scan data on denial',
  )
  if (body.trim() && status !== 404) {
    let result
    try {
      result = JSON.parse(body)
    } catch {
      assert.fail('Unexpected denial format')
    }
    assert.deepEqual(Object.keys(result), ['error'])
    assert(Object.keys(result.error).every((key) => ['code', 'message'].includes(key)))
    assert(Object.values(result.error).every((value) => typeof value === 'string'))
  }
}
