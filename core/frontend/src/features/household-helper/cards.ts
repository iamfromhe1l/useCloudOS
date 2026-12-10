export const cards = [
  {
    id: 'storage',
    title: 'Data space',
    value: '30 GB available',
    detail: 'Example: 30 GB available out of 32 GB on a reported data volume. Not a live reading.',
    aliases: [
      'free space',
      'disk space',
      'storage',
      'available space',
      'свободное место',
      'сколько места',
      'место на диске',
      'хранилище',
    ],
  },
  {
    id: 'backup',
    title: 'Last Backup',
    value: 'Example backup completed',
    detail:
      'Example: last recorded backup on 14 October 2026 at 12:00 UTC. A restore has not been tested.',
    aliases: [
      'last backup',
      'backup',
      'backup status',
      'последний бэкап',
      'резервная копия',
      'последняя копия',
      'когда бэкап',
    ],
  },
  {
    id: 'apps',
    title: 'Application status',
    value: '2 example apps reported',
    detail:
      'Example: Files is ready, Backup status is unknown. No live application status is checked.',
    aliases: [
      'app status',
      'application status',
      'apps',
      'applications',
      'статус приложений',
      'приложения',
      'какие приложения',
    ],
  },
] as const

function normalize(value: string) {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function findCards(query: string) {
  const input = normalize(query)
  if (!input) return []
  return cards.filter((card) =>
    card.aliases.some((alias) => (' ' + input + ' ').includes(' ' + normalize(alias) + ' ')),
  )
}
