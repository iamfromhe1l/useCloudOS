import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'

const sha256Pattern = /^[0-9a-f]{64}$/
const maxPackageBytes = 128 * 1024 * 1024

export function selectsExplicitPair(env: NodeJS.ProcessEnv) {
  return (
    env.USECLOUD_FILES_BASE_VERSION !== undefined ||
    env.USECLOUD_FILES_TARGET_VERSION !== undefined ||
    env.USECLOUD_FILES_BASE_PACKAGE_SHA256 !== undefined ||
    env.USECLOUD_FILES_PACKAGE_SHA256 !== undefined
  )
}

export function selectFilesUpgradePair(env: NodeJS.ProcessEnv) {
  if (!selectsExplicitPair(env)) return { paired: false, base: '0.3.0', target: '0.4.0' } as const
  if (
    env.USECLOUD_FILES_BASE_VERSION !== '0.6.0' ||
    env.USECLOUD_FILES_TARGET_VERSION !== '0.7.0'
  ) {
    throw new Error('Explicit paired QA requires Files 0.6.0 → 0.7.0')
  }
  return { paired: true, base: '0.6.0', target: '0.7.0' } as const
}

export function sha256(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex')
}

// Read and pin the bytes passed to the browser, not just the filename. This
// prevents an artifact changing between preflight and the two consent dialogs.
async function pinnedPackage(path: string | undefined, digest: string | undefined, label: string) {
  if (!path || !digest || !sha256Pattern.test(digest)) {
    throw new Error(label + ' requires a local file and explicit lowercase SHA-256')
  }
  const info = await stat(path)
  if (
    !info.isFile() ||
    info.size < 1 ||
    info.size > maxPackageBytes ||
    !path.endsWith('.usecloud')
  ) {
    throw new Error(label + ' must be a non-empty bounded .usecloud file')
  }
  const buffer = await readFile(path)
  if (buffer.length !== info.size || sha256(buffer) !== digest) {
    throw new Error(label + ' does not match the expected package SHA-256')
  }
  return { file: { name: basename(path), mimeType: 'application/zip', buffer }, digest }
}

export async function pairedFilesArtifacts(env: NodeJS.ProcessEnv) {
  const base = await pinnedPackage(
    env.USECLOUD_FILES_BASE_PACKAGE,
    env.USECLOUD_FILES_BASE_PACKAGE_SHA256,
    'Base package',
  )
  const target = await pinnedPackage(
    env.USECLOUD_FILES_PACKAGE,
    env.USECLOUD_FILES_PACKAGE_SHA256,
    'Target package',
  )
  if (base.digest === target.digest) throw new Error('Expected two distinct package digests')
  if (!env.USECLOUD_FILES_PUBLISHER_RECORD) {
    throw new Error('Paired QA requires the disposable publisher public record')
  }
  const publisher: unknown = JSON.parse(await readFile(env.USECLOUD_FILES_PUBLISHER_RECORD, 'utf8'))
  if (!publisher || typeof publisher !== 'object') {
    throw new Error('Paired QA requires the disposable publisher public record')
  }
  const { keyId, publisherId, name, publicKey } = publisher as Record<string, unknown>
  if (
    typeof keyId !== 'string' ||
    !sha256Pattern.test(keyId) ||
    typeof publisherId !== 'string' ||
    !publisherId ||
    typeof name !== 'string' ||
    !name ||
    typeof publicKey !== 'string'
  ) {
    throw new Error('Paired QA requires the expected publisher public record')
  }
  const rawKey = Buffer.from(publicKey, 'base64')
  if (rawKey.length !== 32 || rawKey.toString('base64') !== publicKey || sha256(rawKey) !== keyId) {
    throw new Error('Paired QA publisher fingerprint does not match the public key')
  }
  return {
    base,
    target,
    publisherKey: keyId,
    publisherRecord: { keyId, publisherId, name, publicKey },
  }
}
