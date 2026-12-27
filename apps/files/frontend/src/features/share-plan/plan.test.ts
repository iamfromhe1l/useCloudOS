import { describe, expect, it } from 'vitest'

import { project, suggest, validFolder } from './plan'

describe('read-only Samba projection', () => {
  it.each([
    '',
    '..',
    '/docs',
    'a//b',
    'a/.',
    'a/../b',
    'a/',
    'a\\b',
    'a%b',
    'a\nb',
    'a\u202eb',
    '.upload-tmp',
    '文'.repeat(86),
    'a/'.repeat(2050) + 'a',
  ])('rejects invalid or ambiguous paths %#', (path) => expect(validFolder(path)).toBe(false))
  it.each([
    '',
    'global',
    'Homes',
    'printers',
    'admin$',
    'a b',
    'a\nb',
    'a]',
    'a#',
    'a=1',
    'x%U',
    'a/b',
    'a\\b',
    'COM2',
    'a'.repeat(33),
  ])('rejects reserved or unsafe names %#', (name) => expect(project(name)).toBeNull())
  it('separates relative display path from an inert section and placeholders', () => {
    expect(validFolder('Work/Счета 2026')).toBe(true)
    expect(suggest('Work/Счета 2026')).toBe('Documents')
    expect(project('Home-2')).toEqual({
      finder: 'smb://<server>/Home-2',
      explorer: '\\\\<server>\\Home-2',
      preview:
        '[Home-2]\navailable = no\nread only = yes\nguest ok = no\nbrowseable = no\nfollow symlinks = no\nwide links = no',
    })
  })
})
