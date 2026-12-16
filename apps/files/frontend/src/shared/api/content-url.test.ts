import { describe, expect, it } from 'vitest'

import { contentURL } from './content-url'

const GATEWAY_PATHNAME = '/api/apps/files/content'

function parse(url: string): URL {
  return new URL(url, 'http://gateway.test')
}

describe('contentURL', () => {
  it('targets the exact files content gateway pathname', () => {
    expect(parse(contentURL('plain.txt')).pathname).toBe(GATEWAY_PATHNAME)
  })

  it('emits exactly one query key named path', () => {
    const url = parse(contentURL('any path.txt'))
    expect([...url.searchParams.keys()]).toEqual(['path'])
    expect(url.searchParams.getAll('path')).toHaveLength(1)
  })

  it('roundtrips nested Cyrillic paths with spaces exactly', () => {
    const path = 'отчёты/проект Космос/архив 2024/договор № 3.txt'
    const url = parse(contentURL(path))
    expect(url.searchParams.get('path')).toBe(path)
    expect(url.searchParams.getAll('path')).toEqual([path])
  })

  it('roundtrips + & # ? = characters without injection', () => {
    const path = 'a+b & c#d?e=f=g'
    const url = parse(contentURL(path))
    expect(url.searchParams.get('path')).toBe(path)
    expect([...url.searchParams.keys()]).toEqual(['path'])
    expect(url.hash).toBe('')
  })

  it('keeps a literal %2F as data, never decodes it to a slash', () => {
    const path = 'dir%2Fname.txt'
    expect(contentURL(path)).toBe(`${GATEWAY_PATHNAME}?path=dir%252Fname.txt`)
    const url = parse(contentURL(path))
    expect(url.searchParams.get('path')).toBe(path)
  })

  it('roundtrips emoji filenames exactly', () => {
    const path = 'фото 📁/заголовок 🚀🌟 (копия).png'
    const url = parse(contentURL(path))
    expect(url.searchParams.get('path')).toBe(path)
  })

  it('never produces a hash fragment', () => {
    for (const path of ['a#b', 'x#frag?y=1', '#', 'отчёт#1']) {
      expect(parse(contentURL(path)).hash).toBe('')
    }
  })

  it('never injects extra query keys from path content', () => {
    for (const path of ['x?path=evil', 'x&evil=1', 'x?path=evil#frag', '?path=a&path=b']) {
      const url = parse(contentURL(path))
      expect([...url.searchParams.keys()]).toEqual(['path'])
      expect(url.searchParams.get('path')).toBe(path)
      expect(url.hash).toBe('')
    }
  })
})
