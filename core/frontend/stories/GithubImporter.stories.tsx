import type { Meta, StoryObj } from '@storybook/react-vite'

import {
  GithubRepositoryPreview,
  type RepositoryMetadata,
} from '@/features/github-importer-preview'

const meta = {
  title: 'Catalog/GitHub repository preview',
  component: GithubRepositoryPreview,
} satisfies Meta<typeof GithubRepositoryPreview>
export default meta
type Story = StoryObj<typeof meta>

const fixtures: RepositoryMetadata[] = [
  {
    repository: 'example-owner/example-library',
    name: 'Example Library',
    description: 'Synthetic local metadata for a reading room application.',
    reference: 'v1.2.0',
    version: '1.2.0',
    packages: [{ name: 'example-library', version: '1.2.0' }],
    composeServices: ['reader', 'catalog'],
  },
  {
    repository: 'example-owner/example-notes',
    name: 'Example Notes',
    description: null,
    reference: 'main',
    version: null,
    packages: [],
    composeServices: null,
  },
]
export const Offline: Story = { args: { fixtures } }
