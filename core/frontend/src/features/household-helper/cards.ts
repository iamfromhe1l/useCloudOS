import { findTopics } from './matching'

export const cards = [
  {
    id: 'storage',
    title: 'Data space',
    value: '30 GB available',
    detail: 'Example: 30 GB available out of 32 GB on a reported data volume. Not a live reading.',
  },
  {
    id: 'backup',
    title: 'Last Backup',
    value: 'Example backup completed',
    detail:
      'Example: last recorded backup on 14 October 2026 at 12:00 UTC. A restore has not been tested.',
  },
  {
    id: 'apps',
    title: 'Application status',
    value: '2 example apps reported',
    detail:
      'Example: Files is ready, Backup status is unknown. No live application status is checked.',
  },
] as const

export function findCards(query: string) {
  return findTopics(query).map((topic) => cards.find((card) => card.id === topic)!)
}
