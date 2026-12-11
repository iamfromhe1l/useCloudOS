// Offline release identity gate for already-built local workspace outputs.
// Does not pack, sign, publish, install, or replace any native app artifact.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseManifest } from '@usecloud/manifest'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = async (relative) => readFile(join(root, relative), 'utf8')
const json = async (relative) => JSON.parse(await read(relative))
const lock = await json('package-lock.json')
const workspaces = Object.entries(lock.packages).filter(
  ([path, pkg]) => path && !path.startsWith('node_modules/') && pkg.name?.startsWith('@usecloud/'),
)
const versions = new Map()
for (const [path, locked] of workspaces) {
  const actual = await json(join(path, 'package.json'))
  assert.equal(locked.version, actual.version, path + ' version in lockfile')
  assert.equal(locked.name, actual.name, path + ' package identity in lockfile')
  versions.set(actual.name, actual.version)
  for (const kind of ['dependencies', 'devDependencies']) {
    assert.deepEqual(locked[kind] ?? {}, actual[kind] ?? {}, path + ' ' + kind + ' in lockfile')
  }
}
for (const [path] of workspaces) {
  const actual = await json(join(path, 'package.json'))
  for (const [name, requested] of Object.entries({
    ...actual.dependencies,
    ...actual.devDependencies,
  })) {
    if (versions.has(name)) {
      assert.equal(requested, versions.get(name), path + ' dependency ' + name)
    }
  }
}
for (const [packageRoot, manifestPath] of [
  ['apps/files/frontend', 'apps/files/manifest/manifest.yaml'],
  ['apps/backup/frontend', 'apps/backup/manifest/manifest.yaml'],
  ['apps/containers/frontend', 'apps/containers/manifest/manifest.yaml'],
  ['examples/hello-app', 'examples/hello-app/manifest.yaml'],
]) {
  const parsed = parseManifest(await read(manifestPath))
  assert.ok(parsed.valid, manifestPath + ': ' + (parsed.errors ?? []).join(', '))
  const { manifest } = parsed
  const pkg = await json(join(packageRoot, 'package.json'))
  const { id, version } = manifest.metadata
  const element = 'usecloud-' + id + '-v' + version.replaceAll('.', '-')
  assert.equal(version, pkg.version, id + ' package/manifest version')
  assert.equal(manifest.frontend.element, element, id + ' version-qualified element')
  assert.equal(manifest.platform.hostVersion, 1, id + ' HostContext contract')
  const compiled = await read(
    join(packageRoot, 'dist', manifest.frontend.entry.slice('frontend/'.length)),
  )
  assert.ok(compiled.includes(element), id + ' compiled registration identity')
  for (const style of manifest.frontend.styles) {
    assert.ok(
      (await read(join(packageRoot, 'dist', style.slice('frontend/'.length)))).length > 0,
      id + ' packaged stylesheet ' + style,
    )
  }
  console.log(id + ' ' + version + ' / ' + element + ' / HostContext v1 / entry and styles PASS')
}
console.log(
  'Workspace versions and locked internal dependencies PASS (no native package certification).',
)
