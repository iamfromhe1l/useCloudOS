import { describe, expect, it } from 'vitest'

import { parseCompose } from './parseCompose'

function plan(source: string) {
  const result = parseCompose(source)
  if (result.kind !== 'ready') throw new Error('Expected preview')
  return result.plan
}

describe('static plan subset', () => {
  it('excludes both conflicting mappings but keeps independent UDP', () => {
    const result = plan(`
services:
  web:
    image: example/web:1
    ports: ["8080:80", "8080:81/udp"]
  other:
    image: example/other:2
    ports:
      - target: 80
        published: 8080
`)
    expect(result.services[0]?.ports).toEqual([{ published: 8080, target: 81, protocol: 'udp' }])
    expect(result.services[1]?.ports).toEqual([])
    expect(result.issues.map((i) => i.field)).toEqual([
      'services.web.ports',
      'services.other.ports',
    ])
    expect(result.issues.every((i) => i.reason.includes('8080/tcp'))).toBe(true)
  })

  it('resolves literal named volumes and excludes ambiguous declarations and mounts', () => {
    const result = plan(`
services:
  web:
    image: example/web:1
    volumes: ["missing:/other", "cache:/data", "cache:/data:ro", "Cache:/upper", "external:/external", "good:/ok:ro"]
volumes:
  cache:
  Cache:
  external: {external: true}
  good:
`)
    expect(result.namedVolumes).toEqual(['good'])
    expect(result.services[0]?.volumes).toEqual([{ source: 'good', target: '/ok', readOnly: true }])
    expect(result.issues.length).toBe(8)
  })

  it('excludes a case-only collision even when one declaration has unsupported options', () => {
    const result = plan(`
services:
  web:
    image: example/web:1
    volumes: ["cache:/data", "Cache:/other", "good:/ok"]
volumes:
  cache:
  Cache: {external: true}
  good:
`)
    expect(result.namedVolumes).toEqual(['good'])
    expect(result.services[0]?.volumes).toEqual([
      { source: 'good', target: '/ok', readOnly: false },
    ])
    expect(result.issues).toEqual(
      expect.arrayContaining([
        {
          field: 'volumes.Cache',
          reason: 'Only literal names with empty declarations are included.',
        },
        { field: 'volumes.cache', reason: 'Case-only name collision; declaration excluded.' },
        { field: 'volumes.Cache', reason: 'Case-only name collision; declaration excluded.' },
      ]),
    )
    expect(
      result.issues.filter(
        (i) => i.field === 'services.web.volumes' && i.reason.includes('mount excluded'),
      ),
    ).toHaveLength(2)
  })

  it('excludes duplicate mount targets even when both references exist', () => {
    const result = plan(`
services:
  web:
    image: example/web:1
    volumes: ["first:/data", "second:/data"]
volumes:
  first:
  second:
`)
    expect(result.services[0]?.volumes).toEqual([])
    expect(result.issues.every((i) => i.reason.includes('target is declared more than once'))).toBe(
      true,
    )
  })

  it('does not resolve interpolation, aliases, host paths, or unsupported fields', () => {
    const result = plan(
      `
services:
  Web:
    image: example/web:1
  web:
    image: example/web:1
  another:
    image: "$"
    environment: {TOKEN: synthetic-ignored-value}
    depends_on: [missing]
    ports: ["0:80", "65536:80", "80", "127.0.0.1:80:80", "8000-8002:80-82"]
    volumes: ["./local:/data", "/local:/data", "cache:/../data"]
volumes:
  cache:
`.replace('"$"', '"' + '$' + '{IMAGE}"'),
    )
    expect(result.services).toEqual([{ name: 'another', image: null, ports: [], volumes: [] }])
    expect(result.issues.map((i) => i.field)).toEqual(
      expect.arrayContaining([
        'services.Web',
        'services.web',
        'services.another.environment',
        'services.another.depends_on',
        'services.another.image',
      ]),
    )
    expect(JSON.stringify(result)).not.toContain('synthetic-ignored-value')
    expect(JSON.stringify(result)).not.toContain('/local')
    expect(JSON.stringify(result)).not.toContain('$' + '{IMAGE}')
  })

  it('rejects long-form extras and nonliteral values rather than guessing defaults', () => {
    const result = plan(`
services:
  anchor:
    image: &image example/web:1
  other:
    image: *image
    ports:
      - {target: 80, published: 8080, host_ip: 127.0.0.1}
      - {target: 80, published: 8081, protocol: sctp}
    volumes:
      - {type: bind, source: /local, target: /data}
      - {type: volume, source: cache, target: /data, read_only: "true"}
volumes:
  cache:
`)
    expect(result.services[1]).toEqual({ name: 'other', image: null, ports: [], volumes: [] })
    expect(result.issues).toHaveLength(5)
  })
})
