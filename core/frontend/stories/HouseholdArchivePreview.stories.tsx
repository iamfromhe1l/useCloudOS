import type { Meta, StoryObj } from '@storybook/react-vite'

import { HouseholdArchivePreview } from './household-archive-preview/HouseholdArchivePreview'

const meta = {
  title: 'Prototype/Household archive preview',
  component: HouseholdArchivePreview,
} satisfies Meta<typeof HouseholdArchivePreview>

export default meta
type Story = StoryObj<typeof meta>
export const Preview: Story = {}
