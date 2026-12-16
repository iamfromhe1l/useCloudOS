import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import {
  pairedFilesArtifacts,
  pairedCoreBuild,
  selectFilesUpgradePair,
  sha256,
} from './files-upgrade-inputs.ts'
import { assertRetainedPermissions, pairedRegistryEntry } from './files-upgrade-assertions.ts'

test('legacy default and explicit pair selection', () => {
  assert.deepEqual(selectFilesUpgradePair({}), { paired: false, base: '0.3.0', target: '0.4.0' })
  assert.deepEqual(
    selectFilesUpgradePair({
      USECLOUD_FILES_BASE_VERSION: '0.6.0',
      USECLOUD_FILES_TARGET_VERSION: '0.7.0',
    }),
    { paired: true, base: '0.6.0', target: '0.7.0' },
  )
  for (const invalid of [
    { USECLOUD_FILES_BASE_VERSION: '0.6.0' },
    { USECLOUD_FILES_BASE_VERSION: '0.7.0', USECLOUD_FILES_TARGET_VERSION: '0.6.0' },
    { USECLOUD_FILES_PACKAGE_SHA256: 'a'.repeat(64) },
  ]) {
    assert.throws(() => selectFilesUpgradePair(invalid), /requires Files 0.6.0/)
  }
})

test('pin exact synthetic bytes and decline missing or mismatched inputs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'files-pair-inputs-'))
  try {
    // Opaque synthetic bytes, NOT signed or installable packages. Only local
    // preflight is tested here. Store verifies signatures on the native run.
    const base = Buffer.from('synthetic base bytes')
    const target = Buffer.from('synthetic target bytes')
    const key = Buffer.alloc(32, 7)
    const publisher = {
      keyId: sha256(key),
      publisherId: 'qa',
      name: 'QA',
      publicKey: key.toString('base64'),
    }
    const env = {
      USECLOUD_FILES_BASE_PACKAGE: join(root, 'base.usecloud'),
      USECLOUD_FILES_PACKAGE: join(root, 'target.usecloud'),
      USECLOUD_FILES_BASE_PACKAGE_SHA256: sha256(base),
      USECLOUD_FILES_PACKAGE_SHA256: sha256(target),
      USECLOUD_FILES_PUBLISHER_RECORD: join(root, 'publisher.json'),
    }
    await writeFile(env.USECLOUD_FILES_BASE_PACKAGE, base)
    await writeFile(env.USECLOUD_FILES_PACKAGE, target)
    await writeFile(env.USECLOUD_FILES_PUBLISHER_RECORD, JSON.stringify(publisher))
    const pinned = await pairedFilesArtifacts(env)
    assert.deepEqual(pinned.base.file.buffer, base)
    assert.deepEqual(pinned.target.file.buffer, target)
    assert.equal(pinned.publisherKey, publisher.keyId)
    assert.deepEqual(pinned.publisherRecord, publisher)
    await assert.rejects(
      pairedFilesArtifacts({ ...env, USECLOUD_FILES_PACKAGE_SHA256: undefined }),
      /SHA-256/,
    )
    await assert.rejects(
      pairedFilesArtifacts({ ...env, USECLOUD_FILES_PACKAGE_SHA256: '0'.repeat(64) }),
      /does not match/,
    )
    await assert.rejects(
      pairedFilesArtifacts({ ...env, USECLOUD_FILES_PUBLISHER_RECORD: undefined }),
      /publisher public record/,
    )
    await assert.rejects(
      pairedFilesArtifacts({
        ...env,
        USECLOUD_FILES_PACKAGE: env.USECLOUD_FILES_BASE_PACKAGE,
        USECLOUD_FILES_PACKAGE_SHA256: sha256(base),
      }),
      /distinct package digests/,
    )
    await writeFile(
      env.USECLOUD_FILES_PUBLISHER_RECORD,
      JSON.stringify({ ...publisher, keyId: '0'.repeat(64) }),
    )
    await assert.rejects(pairedFilesArtifacts(env), /fingerprint/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('require an exact recorded Core build for paired QA', () => {
  const env = {
    USECLOUD_FILES_CORE_VERSION: 'qa-build',
    USECLOUD_FILES_CORE_COMMIT: 'a'.repeat(12),
    USECLOUD_FILES_CORE_BUILD_TIME: '2026-12-13T10:00:00Z',
  }
  assert.deepEqual(pairedCoreBuild(env), {
    version: env.USECLOUD_FILES_CORE_VERSION,
    commit: env.USECLOUD_FILES_CORE_COMMIT,
    build_time: env.USECLOUD_FILES_CORE_BUILD_TIME,
  })
  for (const changed of [
    { USECLOUD_FILES_CORE_VERSION: undefined },
    { USECLOUD_FILES_CORE_COMMIT: 'unknown' },
    { USECLOUD_FILES_CORE_BUILD_TIME: 'unknown' },
  ])
    assert.throws(() => pairedCoreBuild({ ...env, ...changed }), /recorded Core/)
})

test('require an exact UTC calendar date for paired QA', () => {
  const env = {
    USECLOUD_FILES_CORE_VERSION: 'qa-build',
    USECLOUD_FILES_CORE_COMMIT: 'a'.repeat(12),
  }
  const parseBuildTime = (buildTime) =>
    pairedCoreBuild({ ...env, USECLOUD_FILES_CORE_BUILD_TIME: buildTime }).build_time

  const leapDay = '2024-02-29T10:00:00Z'
  assert.equal(parseBuildTime(leapDay), leapDay)
  for (const invalid of [
    '2026-02-31T10:00:00Z',
    '2026-02-29T10:00:00Z',
    '2026-04-31T10:00:00Z',
    '2026-02-28T24:00:00Z',
    '2026-02-28T10:00:00.000Z',
    '2026-02-28T10:00:00+00:00',
    '2026-02-28T10:00Z',
    '2026-02-28T10:00:00Z ',
  ]) {
    assert.throws(() => parseBuildTime(invalid), /UTC build time/, invalid)
  }
})

test('only files.family is newly granted; no membership assumption', () => {
  const baseDigest = 'a'.repeat(64)
  const targetDigest = 'b'.repeat(64)
  const publisherKey = 'c'.repeat(64)
  const family = 'files.family'
  const old = ['storage.shared.read', 'storage.shared.write', 'notifications.send']
  const grants = old.slice(0, 2) // old notification request was not granted
  const entry = {
    manifest: { metadata: { id: 'files', version: '0.6.0' }, permissions: old },
    status: 'running',
    digest: baseDigest,
    publisherKey,
    trust: 'verified',
    updateSnapshot: 'd'.repeat(64),
    grants,
    effectivePermissions: grants,
  }
  const before = pairedRegistryEntry(entry, '0.6.0', baseDigest, publisherKey)
  assert.throws(() =>
    pairedRegistryEntry(
      { ...entry, grants: [...grants, family] },
      '0.6.0',
      baseDigest,
      publisherKey,
    ),
  )
  assert.throws(() =>
    pairedRegistryEntry(
      { ...entry, manifest: { ...entry.manifest, permissions: [...old, family] } },
      '0.6.0',
      baseDigest,
      publisherKey,
    ),
  )
  const after = pairedRegistryEntry(
    {
      ...entry,
      manifest: { metadata: { id: 'files', version: '0.7.0' }, permissions: [...old, family] },
      digest: targetDigest,
      grants: [...grants, family],
    },
    '0.7.0',
    targetDigest,
    publisherKey,
  )
  assert.doesNotThrow(() => assertRetainedPermissions(before, after))
  assert.doesNotThrow(() =>
    assertRetainedPermissions(before, { ...after, effectivePermissions: [...grants, family] }),
  )
  for (const bad of [
    { ...after, grants },
    { ...after, grants: [...grants, family, 'notifications.send'] },
    { ...after, grants: ['storage.shared.read', family] },
    { ...after, effectivePermissions: [...grants, 'notifications.send'] },
    { ...after, manifest: { ...after.manifest, permissions: [...old, family, 'docker.manage'] } },
  ])
    assert.throws(() => assertRetainedPermissions(before, bad))
})
