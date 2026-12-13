import { describe, expect, it } from 'vitest'

import { MAX_COMPOSE_BYTES, parseCompose } from './parseCompose'

const complete = (...values: string[]) => ({ values, incomplete: false })
const partial = (...values: string[]) => ({ values, incomplete: true })

describe('local Compose preview', () => {
  it('reads short and long declarations as display text', () => {
    const result = parseCompose(`
services:
  web:
    image: example/web:1
    ports:
      - "8080:80"
      - target: 443
        published: "8443"
        protocol: tcp
    volumes:
      - cache:/data
      - type: volume
        source: cache
        target: /cache
        read_only: true
  worker:
    image: example/worker:2
volumes:
  cache:
`)
    expect(result).toEqual({
      kind: 'ready',
      services: [
        {
          name: 'web',
          image: complete('example/web:1'),
          ports: complete('8080:80', 'target: 443 · published: 8443 · protocol: tcp'),
          volumes: complete(
            'cache:/data',
            'type: volume · source: cache · target: /cache · read_only: true',
          ),
        },
        {
          name: 'worker',
          image: complete('example/worker:2'),
          ports: complete(),
          volumes: complete(),
        },
      ],
      volumes: complete('cache'),
      warnings: [],
      plan: {
        services: [
          {
            name: 'web',
            image: 'example/web:1',
            ports: [
              { published: 8080, target: 80, protocol: 'tcp' },
              { published: 8443, target: 443, protocol: 'tcp' },
            ],
            volumes: [
              { source: 'cache', target: '/data', readOnly: false },
              { source: 'cache', target: '/cache', readOnly: true },
            ],
          },
          { name: 'worker', image: 'example/worker:2', ports: [], volumes: [] },
        ],
        namedVolumes: ['cache'],
        issues: [],
      },
    })
  })

  it('reports unsupported fields without including their values', () => {
    const result = parseCompose(`
services:
  web:
    image: example/web:1
    restart: always
    environment:
      SAMPLE_LABEL: sample-value
    ports: "80"
volumes:
  cache:
    driver: local
name: example
`)
    expect(result.kind).toBe('ready')
    if (result.kind !== 'ready') throw new Error('Expected preview')
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        'Document: ignored fields — name',
        'Service web: ignored fields — restart, environment',
        'Service web: ports must be a list; not shown.',
        'Volume declaration options are not interpreted.',
      ]),
    )
    expect(JSON.stringify(result)).not.toContain('sample-value')
    expect(result.services[0]?.ports).toEqual(partial())
    expect(result.volumes).toEqual(partial('cache'))
  })

  it('distinguishes empty, malformed and unsupported documents', () => {
    expect(parseCompose('  ')).toEqual({ kind: 'empty' })
    for (const value of [
      'services: [',
      'name: sample',
      'services: {}',
      'services:\n  sample: hello',
      'services: {}\n---\nservices: {}',
    ]) {
      expect(parseCompose(value).kind).toBe('error')
    }
    expect(parseCompose('a'.repeat(MAX_COMPOSE_BYTES + 1))).toEqual({
      kind: 'error',
      message: 'Compose files must be 64 KiB or smaller.',
    })
  })

  it('shows undeclared data and ordinary unsupported entry shapes', () => {
    const result = parseCompose('services:\n  example:\n    ports:\n      - 80\n      - [81]\n')
    expect(result.kind).toBe('ready')
    if (result.kind !== 'ready') throw new Error('Expected preview')
    expect(result.services).toEqual([
      { name: 'example', image: complete(), ports: partial('80'), volumes: complete() },
    ])
    expect(result.warnings).toEqual([
      'Service example: no image declared.',
      'Service example: ports entry 2: unsupported entry; not shown.',
    ])
  })

  it('distinguishes omitted, empty, absent and partial declarations', () => {
    const result = parseCompose(`
services:
  first:
    image: []
    ports: []
    volumes: unsupported
  second:
    image: example/worker:2
    ports:
      - target: 80
        name: sample
      - [81]
volumes: []
`)
    expect(result.kind).toBe('ready')
    if (result.kind !== 'ready') throw new Error('Expected preview')
    expect(result.services[0]).toEqual({
      name: 'first',
      image: partial(),
      ports: complete(),
      volumes: partial(),
    })
    expect(result.services[1]?.ports).toEqual(partial('target: 80'))
    expect(result.services[1]?.volumes).toEqual(complete())
    expect(result.volumes).toEqual(partial())
  })

  it('keeps the 40 service boundary', () => {
    const document = (count: number) =>
      'services:\n' +
      Array.from(
        { length: count },
        (_, i) => '  service-' + i + ': { image: example/image:1 }',
      ).join('\n')
    const exact = parseCompose(document(40))
    expect(exact.kind).toBe('ready')
    if (exact.kind === 'ready') expect(exact.services).toHaveLength(40)
    expect(parseCompose(document(41))).toEqual({
      kind: 'error',
      message: 'Preview supports up to 40 services.',
    })
  })

  it('keeps the 32 entry boundary for ports, service volumes and named volumes', () => {
    const document = (count: number) => {
      const items = Array.from({ length: count }, (_, i) => i)
      return (
        'services:\n  web:\n    image: example/web:1\n    ports:\n' +
        items.map((i) => '      - "' + (8000 + i) + ':80"').join('\n') +
        '\n    volumes:\n' +
        items.map((i) => '      - cache-' + i + ':/data-' + i).join('\n') +
        '\nvolumes:\n' +
        items.map((i) => '  cache-' + i + ':').join('\n')
      )
    }
    const exact = parseCompose(document(32))
    const omitted = parseCompose(document(33))
    if (exact.kind !== 'ready' || omitted.kind !== 'ready') throw new Error('Expected preview')
    for (const field of [exact.services[0]?.ports, exact.services[0]?.volumes, exact.volumes]) {
      expect(field?.values).toHaveLength(32)
      expect(field?.incomplete).toBe(false)
    }
    for (const field of [
      omitted.services[0]?.ports,
      omitted.services[0]?.volumes,
      omitted.volumes,
    ]) {
      expect(field).toEqual(partial())
    }
  })

  it('keeps the 512-character scalar boundary', () => {
    const exactText = 'example/' + 'a'.repeat(512 - 'example/'.length)
    const document = (image: string) => 'services:\n  web:\n    image: ' + image
    const exact = parseCompose(document(exactText))
    const omitted = parseCompose(document(exactText + 'a'))
    if (exact.kind !== 'ready' || omitted.kind !== 'ready') throw new Error('Expected preview')
    expect(exact.services[0]?.image).toEqual(complete(exactText))
    expect(omitted.services[0]?.image).toEqual(partial())
  })

  it('counts UTF-8 bytes, not only JavaScript characters', () => {
    const prefix = 'services:\n  web:\n    image: example/web:1\n# '
    const remaining = MAX_COMPOSE_BYTES - new TextEncoder().encode(prefix).length
    const exact = prefix + 'é'.repeat(Math.floor(remaining / 2)) + ' '.repeat(remaining % 2)
    expect(new TextEncoder().encode(exact)).toHaveLength(MAX_COMPOSE_BYTES)
    expect(parseCompose(exact).kind).toBe('ready')
    expect(parseCompose(exact + 'é')).toEqual({
      kind: 'error',
      message: 'Compose files must be 64 KiB or smaller.',
    })
  })
})
