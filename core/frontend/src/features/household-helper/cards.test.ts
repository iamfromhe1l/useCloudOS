import { describe, expect, it } from 'vitest'

import { findCards } from './cards'

describe('household example card search', () => {
  it.each([
    ['How much FREE SPACE?', 'storage'],
    ['Свободное место?', 'storage'],
    ['Когда последний бэкап?', 'backup'],
    ['last backup', 'backup'],
    ['СТАТУС ПРИЛОЖЕНИЙ', 'apps'],
    ['app status', 'apps'],
  ])('matches %s', (query, id) => expect(findCards(query).map((card) => card.id)).toEqual([id]))
  it('returns deterministic unique matches', () =>
    expect(findCards('apps, free space, backup, storage').map((card) => card.id)).toEqual([
      'storage',
      'backup',
      'apps',
    ]))
  it.each(['', '   ', 'notebook', 'backupsomething', 'unrelated question'])(
    'does not invent a card for %s',
    (query) => expect(findCards(query)).toEqual([]),
  )
})
