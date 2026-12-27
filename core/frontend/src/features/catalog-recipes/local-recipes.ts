import type { CatalogRecipe } from './recipe'

export interface LocalRecipe {
  id: string
  label: string
  source: unknown
}

// Reviewed alongside apps/backup/README.md. This is a tool required by
// Backup, never the source of either first-party application package.
const restic = {
  requirement: 'Restic 0.20.0',
  repository: 'restic/restic',
  tag: 'v0.20.0',
} as const

const sharedFiles: CatalogRecipe = {
  schemaVersion: 1,
  title: 'Shared files and recovery',
  description: 'A proposed collection for browsing shared files and recovering previous versions.',
  applications: [
    {
      id: 'files',
      name: 'Files',
      version: '0.7.0',
      upstream: 'useCloudOS · apps/files',
      dependencies: [],
      requirements: ['Shared storage; write access is required for file changes.'],
    },
    {
      id: 'backup',
      name: 'Backup',
      version: '0.16.0',
      upstream: 'useCloudOS · apps/backup',
      dependencies: [],
      requirements: [
        'Shared storage',
        restic.requirement,
        'App storage or a configured backup drive',
      ],
    },
  ],
}

// Curated from the versioned first-party manifests and READMEs.
// This metadata does not imply installed packages, compatibility, or publisher trust.
export const localRecipes: readonly LocalRecipe[] = [
  { id: 'shared-files-recovery', label: sharedFiles.title, source: sharedFiles },
]

// Untrusted format-1 strings cannot nominate a network destination.
export function documentedRequirement(entry: LocalRecipe) {
  if (entry !== localRecipes[0] || entry.source !== sharedFiles) return
  const app = sharedFiles.applications.find((item) => item.id === 'backup')
  if (app?.requirements.includes(restic.requirement)) return { ...restic, application: app.name }
}
