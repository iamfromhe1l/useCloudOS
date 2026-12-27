import { expect, it } from 'vitest'

import { parseCompose } from './parseCompose'

function plan(declaration: string, other = '  db: {image: db:1}') {
  const result = parseCompose(
    'services:\n  web:\n    image: web:1\n    depends_on: ' + declaration + '\n' + other,
  )
  if (result.kind !== 'ready') throw Error('Expected a static plan')
  return result.plan
}
it('orders a diamond once and keeps direct edges and independent services', () => {
  const result = plan(
    '[api, cache]',
    `  worker: {image: worker:1}
  api:
    image: api:1
    depends_on:
      - db
  cache: {image: cache:1, depends_on: ["db"]}
  db: {image: db:1}`,
  )
  expect(result.issues).toEqual([])
  expect(result.dependencyOrder).toEqual([
    { service: 'worker', requires: [] },
    { service: 'db', requires: [] },
    { service: 'api', requires: ['db'] },
    { service: 'cache', requires: ['db'] },
    { service: 'web', requires: ['api', 'cache'] },
  ])
})
it.each([
  '[]',
  'null',
  'db',
  '[web]',
  '[DB]',
  '[absent]',
  '[db, db]',
  '[db, false]',
  '[1]',
  '[db, {service: db}]',
  '["${DB}"]',
  '{db: {condition: service_healthy}}',
  '{db: {condition: service_started}}',
  '[&service db, *service]',
  '[db, "db "]',
  '>-\n      db',
])('withholds all edges for %s', (value) => {
  const result = plan(value)
  expect(result.dependencyOrder).toBeNull()
  expect(result.issues.map((i) => i.field)).toContain('services.web.depends_on')
  expect(JSON.stringify(result)).not.toContain('${DB}')
})
it('never exposes even an independent prefix of a cyclic graph', () => {
  const result = plan(
    '[db]',
    `  other: {image: other:1}
  db: {image: db:1, depends_on: [queue]}
  queue: {image: queue:1, depends_on: [web]}`,
  )
  expect(result.dependencyOrder).toBeNull()
  expect(result.issues[0]?.reason).toMatch(/cycle/)
})
it.each(['  DB: {image: db:1}', '  other: {image: other:1, profiles: [dev]}'])(
  'rejects ambiguous or incomplete declarations %s',
  (extra) => {
    expect(plan('[db]', '  db: {image: db:1}\n' + extra).dependencyOrder).toBeNull()
  },
)
it('bounds each list before resolving references', () => {
  const names = Array.from({ length: 33 }, (_, i) => 's' + i)
  const services = names.map((name) => '  ' + name + ': {image: db:1}').join('\n')
  expect(plan('[' + names.slice(0, 32).join(',') + ']', services).dependencyOrder).toHaveLength(34)
  expect(plan('[' + names.join(',') + ']', services).dependencyOrder).toBeNull()
})

it('keeps duplicate keys as document errors and omits ordering when no edges were declared', () => {
  expect(
    parseCompose('services:\n  web: {image: web:1, depends_on: [db], depends_on: [cache]}').kind,
  ).toBe('error')
  const plain = parseCompose('services: {web: {image: web:1}}')
  expect(plain.kind === 'ready' && plain.plan.dependencyOrder).toBeUndefined()
})
