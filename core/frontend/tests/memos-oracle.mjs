// Inputs come from separately reviewed public pins and the closed contract.
// Never derive either from the browser response or the production decoder.
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'

export const memosPath = '/api/v1/store/candidates/memos'

export function memosOracle(contract, { revision, index, leaf }) {
  assert.match(revision, /^09a8745[0-9a-f]{33}$/)
  assert.match(index, /^sha256:544d36[0-9a-f]{58}$/)
  assert.match(leaf, /^sha256:5466b9[0-9a-f]{58}$/)
  const values = new Set()
  function visit(value) {
    if (value && typeof value === 'object') Object.values(value).forEach(visit)
    else values.add(value)
  }
  visit(contract)
  for (const pin of [revision, index, leaf, 'linux/amd64', 'MIT']) {
    assert.ok(values.has(pin), 'missing reviewed Memos pin')
  }
  assert.match(contract.metadata.release, /^v?26\.11\.3$/)
  assert.ok([...values].some((value) => typeof value === 'string' && value.startsWith('ghcr.io/')))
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
    assert.ok(isDeepStrictEqual(value, contract), 'Memos closed contract mismatch')
  }
}
