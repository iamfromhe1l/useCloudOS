const aliases = {
  storage: [
    'free space',
    'disk space',
    'storage',
    'available space',
    'свободное место',
    'сколько места',
    'место на диске',
    'хранилище',
  ],
  backup: [
    'last backup',
    'backup',
    'backup status',
    'последний бэкап',
    'резервная копия',
    'последняя копия',
    'когда бэкап',
  ],
  apps: [
    'app status',
    'application status',
    'apps',
    'applications',
    'what is not working',
    'статус приложений',
    'приложения',
    'какие приложения',
    'что не работает',
  ],
} as const

export type HouseholdTopic = keyof typeof aliases

function normalize(value: string) {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function findTopics(query: string): HouseholdTopic[] {
  const input = normalize(query)
  if (!input) return []
  return (Object.keys(aliases) as HouseholdTopic[]).filter((topic) =>
    aliases[topic].some((alias) => (' ' + input + ' ').includes(' ' + normalize(alias) + ' ')),
  )
}
