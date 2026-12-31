import type { IconName } from '@/shared/ui'

export const destinations: { id: string; label: string; icon: IconName }[] = [
  { id: 'appearance', label: 'Appearance', icon: 'palette' },
  { id: 'apps', label: 'Apps', icon: 'apps' },
  { id: 'storage', label: 'Storage', icon: 'hardDrive' },
  { id: 'users', label: 'Account & trust', icon: 'checkCircle' },
  { id: 'accessibility', label: 'Accessibility', icon: 'tune' },
  { id: 'system', label: 'Device info', icon: 'dns' },
  { id: 'about', label: 'About', icon: 'info' },
  { id: 'network', label: 'Network', icon: 'networkWifi' },
]

type Task = {
  section: string
  title: string
  words: string
  adminWords?: string
  view?: string
  admin?: boolean
}
const tasks: Task[] = [
  {
    section: 'appearance',
    title: 'Theme & wallpaper',
    words: 'accent color dark light transparency desktop',
  },
  { section: 'apps', title: 'Installed apps', words: 'applications packages' },
  {
    section: 'apps',
    view: 'migration',
    title: 'Plan a move',
    words: 'migration export new server backup',
  },
  {
    section: 'apps',
    view: 'runtime',
    title: 'Runtime review',
    words: 'packages permissions',
    admin: true,
  },
  {
    section: 'storage',
    title: 'Space by location',
    words: 'capacity free used disk data compare',
    adminWords: 'smart health activity inventory',
  },
  {
    section: 'users',
    title: 'Account security',
    words: 'sessions sign out',
    adminWords: 'publisher keys',
  },
  {
    section: 'users',
    view: 'family',
    title: 'Manage family',
    words: 'members household',
    admin: true,
  },
  {
    section: 'accessibility',
    title: 'Display preferences',
    words: 'motion forced colors interaction',
  },
  {
    section: 'system',
    title: 'Device information',
    words: 'system memory processor diagnostics',
    adminWords: 'ups backup power',
  },
  { section: 'network', title: 'Local access', words: 'address connection lan' },
  { section: 'about', title: 'System version', words: 'release usecloudos', adminWords: 'updates' },
]
export function findSettings(input: string, admin: boolean) {
  const terms = input.toLowerCase().trim().split(/\s+/)
  return tasks
    .filter((task) => !task.admin || admin)
    .flatMap((task) => {
      const section = destinations.find((item) => item.id === task.section)!
      const text = [section.label, task.title, task.words, admin ? task.adminWords : '']
        .join(' ')
        .toLowerCase()
      return terms.every((term) => text.includes(term)) ? [{ ...task, ...section }] : []
    })
}
