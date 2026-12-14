import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { pairedFilesArtifacts, selectFilesUpgradePair, sha256 } from './files-upgrade-inputs.ts'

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
