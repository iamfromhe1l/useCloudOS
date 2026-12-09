import { describe, expect, it } from 'vitest'

import { MAX_COMPOSE_BYTES, parseCompose } from './parseCompose'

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
          image: 'example/web:1',
          ports: ['8080:80', 'target: 443 · published: 8443 · protocol: tcp'],
          volumes: [
            'cache:/data',
            'type: volume · source: cache · target: /cache · read_only: true',
          ],
        },
        { name: 'worker', image: 'example/worker:2', ports: [], volumes: [] },
      ],
      volumes: ['cache'],
      warnings: [],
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
    expect(result.services[0]?.ports).toEqual([])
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
    expect(result.services).toEqual([{ name: 'example', image: null, ports: ['80'], volumes: [] }])
    expect(result.warnings).toEqual([
      'Service example: no readable image declared.',
      'Service example: ports entry 2: unsupported entry; not shown.',
    ])
  })
})
