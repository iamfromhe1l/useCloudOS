// Inputs come from separately reviewed public pins and the closed contract.
// Never derive either from the browser response or the production decoder.
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'

export const memosPath = '/api/v1/store/candidates/memos'

// Exact public 26.11.3 manifest bodies rehashed independently of upstreamlock.
// The linked digest identifies descriptor metadata only.
export const memosMetadata = Object.freeze({
  release: '26.11.3',
  source: 'https://github.com/usememos/memos',
  revision: '09a874553a767d0b627c430b896809cf4cf8c3e6',
  publishedAt: '2026-11-28T05:54:50Z',
  license: 'MIT',
  repository: 'ghcr.io/usememos/memos',
  tag: '26.11.3',
  platform: 'linux/amd64',
  indexDigest: 'sha256:544d36b5f2a0747addb16e320bd601fddf626e29d71ddcbd371c3443c2636274',
  manifestDigest: 'sha256:5466b9cc0b652b7f93bba3a3e5f4d77fd8552420c6e98ea07508a04d4bcef86a',
  linkedDigest: 'sha256:acf3927b2fd8f03cb366f3ad76ae4dffd935da899870b3a3fad2942157788d48',
  descriptor: 'slsa-v1-linked',
})

// Provisional QA expectations until the platform's wire keys are published.
export function memosOracle(contract) {
  assert.deepEqual(contract.metadata, memosMetadata)
  assert.equal(contract.digest, 'metadata-match-only')
  assert.equal(contract.provenance, 'unproven')
  assert.equal(contract.signature, 'not-verified')
  assert.equal(contract.package, null)
  assert.equal(contract.publisher, null)
  assert.equal(contract.approval, 'none')
  assert.equal(contract.installation, 'blocked')
  assert.equal(contract.runtime, 'unknown')
  assert.equal(contract.backup, 'unknown')
  assert.equal(contract.proposed.dataTarget, '/var/opt/memos')
  assert.equal(contract.proposed.port, 5230)
  assert.equal(contract.proposed.login, 'upstream')
  assert.equal(contract.proposed.lan, 'default-off')
  assert.equal(contract.proposed.egress, 'default-off')
  assert.equal(contract.proposed.filesMount, false)
  assert.equal(contract.proposed.familyMount, false)
  assert.equal(contract.proposed.data, 'sqlite-private')
  assert.equal(contract.proposed.exposure, 'internal-only')
  assert.equal(contract.layout, 'blocked')
  assert.equal(contract.startupPermissions, 'unverified')
  const reference = structuredClone(contract)
  return (request, response, expected) => {
    assert.equal(request.url(), 'https://localhost' + memosPath)
    assert.equal(request.method(), 'GET')
    assert.ok(request.postData() === null, 'unexpected request body')
    assert.equal(request.headers().accept, 'application/json')
    assert.equal(response.status, expected)
    if (expected !== 200) {
      assert.ok([401, 403, 503].includes(expected))
      assert.ok(
        !/sha256:|metadata|09a8745|26\.11\.3|ghcr\.io|\/var\/opt|REDACT-ME/i.test(response.body),
        'evidence leaked on error',
      )
      return
    }
    assert.equal(response.type.split(';')[0], 'application/json')
    // Don't print a potentially sensitive unexpected body in assertion errors.
    let value
    try {
      value = JSON.parse(response.body)
    } catch {
      assert.fail('invalid Memos JSON')
    }
    assert.ok(isDeepStrictEqual(value, reference), 'Memos closed contract mismatch')
  }
}
