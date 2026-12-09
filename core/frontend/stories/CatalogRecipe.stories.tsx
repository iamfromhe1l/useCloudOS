import type { Meta, StoryObj } from '@storybook/react-vite'

import { RecipePreview } from '@/features/catalog-recipes'

const meta = { title: 'Catalog/Recipe preview', component: RecipePreview } satisfies Meta<
  typeof RecipePreview
>
export default meta
type Story = StoryObj<typeof meta>

const sample = {
  schemaVersion: 1,
  title: 'Example reading room',
  description: 'Synthetic example of two related applications.',
  applications: [
    {
      id: 'example-library',
      name: 'Example Library',
      version: '1.2.0',
      upstream: 'Example project A',
      dependencies: [],
      requirements: ['Persistent library storage (declared)'],
    },
    {
      id: 'example-reader',
      name: 'Example Reader',
      version: '2.0.0',
      upstream: 'Example project B',
      dependencies: ['example-library'],
      requirements: ['Local browser access (declared)'],
    },
  ],
}
export const Ready: Story = { args: { source: sample } }
export const Empty: Story = { args: { source: null } }
export const Invalid: Story = { args: { source: { ...sample, schemaVersion: 2 } } }
export const LongFields: Story = {
  args: {
    source: {
      ...sample,
      title: 'Example' + 'ReadingRoom'.repeat(12),
      description: 'A long local description. '.repeat(19),
      applications: [
        {
          id: 'example-' + 'library'.repeat(8),
          name: 'Example' + 'Library'.repeat(21),
          upstream: 'Example' + 'Project'.repeat(21),
          version: '1.2.0-' + 'a'.repeat(58),
          dependencies: [],
          requirements: ['Storage' + 'Requirement'.repeat(20)],
        },
      ],
    },
  },
}
