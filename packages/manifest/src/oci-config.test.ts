import { readFileSync } from 'node:fs'

import { Ajv } from 'ajv'
import { expect, it } from 'vitest'

import schema from '../schema/app-v1.json'
import { parseManifest, validateManifest } from './index'

const fixtures = JSON.parse(
  readFileSync(new URL('../testdata/oci-config.json', import.meta.url), 'utf8'),
)
const check = new Ajv().compile(schema)
it('shares configured OCI admission vectors with Core and the standalone schema', () => {
  for (const c of fixtures.cases) {
    const m = structuredClone(fixtures.base)
    m.runtime.config = c.config
    if (c.network) m.permissions.push(...c.network)
    if (c.noGrant) m.permissions = []
    if (c.image) m.runtime.image = c.image
    expect(check(m)).toBe(!!c.valid)
    expect(parseManifest(JSON.stringify(m)).valid).toBe(!!c.valid)
    expect(JSON.stringify(validateManifest(m))).not.toContain('fixture-sensitive')
  }
})
it('preserves legacy tags and refuses configuration on other runtimes', () => {
  const m = structuredClone(fixtures.base)
  m.runtime.image = 'example:test'
  m.permissions.push('network.lan', 'network.internet')
  expect(check(m)).toBe(true)
  expect(validateManifest(m).valid).toBe(true)
  for (const type of ['native', 'external', 'managed-oci-group']) {
    m.runtime = { type, config: { env: { TZ: 'UTC' } } }
    expect(validateManifest(m).valid).toBe(false)
  }
})

it('rejects duplicate keys and aliased literals without quoting the input', () => {
  for (const env of ['TZ: UTC, TZ: fixture-sensitive', 'TZ: &utc UTC, LANG: *utc']) {
    expect(() => parseManifest('runtime: {config: {env: {' + env + '}}}')).toThrow(
      'Invalid manifest YAML',
    )
  }
})
