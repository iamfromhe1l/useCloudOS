import type { CatalogRecipe } from './recipe'

export interface LocalRecipe {
  id: string
  label: string
  source: unknown
}

const sharedFiles: CatalogRecipe = {
  schemaVersion: 1,
  title: 'Shared files and recovery',
  description: 'A proposed collection for browsing shared files and recovering previous versions.',
  applications: [
    {
      id: 'files',
      name: 'Files',
      version: '0.5.0',
      upstream: 'useCloudOS · apps/files',
      dependencies: [],
      requirements: ['Shared storage; write access is required for file changes.'],
    },
    {
      id: 'backup',
      name: 'Backup',
      version: '0.15.0',
      upstream: 'useCloudOS · apps/backup',
      dependencies: [],
      requirements: ['Shared storage', 'Restic 0.20.0', 'App storage or a configured backup drive'],
    },
  ],
}

// Curated from first-party manifests and READMEs; versions track the current manifests.
// This metadata does not imply installed packages, compatibility, or publisher trust.
export const localRecipes: readonly LocalRecipe[] = [
  { id: 'shared-files-recovery', label: sharedFiles.title, source: sharedFiles },
]
