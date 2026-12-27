import { expect, it } from 'vitest'

import { compareImport, supportedImage } from './import-comparison'
import { entry } from './store.test.fixtures'

const image = 'registry.example/app@sha256:' + 'a'.repeat(64)
const pkg = entry('app', 'App')
pkg.manifest.runtime = { type: 'container', image, internalPort: 8080 }
const app = {
  id: 'app',
  name: 'App',
  version: '1.0.0',
  requirements: [],
  dependencies: [],
  upstream: 'Example',
}

it('requires an explicit literal tag or digest', () => {
  for (const value of [image, 'app:v1', 'localhost:5000/demo:v2'])
    expect(supportedImage(value)).toBe(true)
  for (const value of [
    'demo',
    'https://host/demo:1',
    'a@sha256:abc',
    'services: x',
    'user:pass@host/a:v1',
    'a:$TAG',
    'a'.repeat(512) + ':a',
  ])
    expect(supportedImage(value)).toBe(false)
})
it('never attributes trust to a stale, ambiguous or different reference', () => {
  expect(compareImport({ image }).reason).toMatch(/unconfirmed/)
  expect(compareImport({ image }, [pkg, pkg]).reason).toMatch(/Multiple/)
  expect(compareImport({ image: image + 'b' }, [pkg]).candidate).toBeUndefined()
  expect(compareImport({ image }, [pkg]).candidate).toBe(pkg)
})
it('binds recipe candidates to both ID and version', () => {
  expect(compareImport({ app }, [pkg]).candidate).toBe(pkg)
  expect(compareImport({ app: { ...app, version: '2.0.0' } }, [pkg]).reason).toMatch(/differs/)
  expect(compareImport({ app }, [entry('other', 'App')]).reason).toMatch(/missing/)
})
