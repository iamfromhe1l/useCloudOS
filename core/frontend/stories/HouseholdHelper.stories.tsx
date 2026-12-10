import type { Meta, StoryObj } from '@storybook/react-vite'

import { HouseholdHelperPreview } from '@/features/household-helper'

const meta = {
  title: 'Prototype/Household helper',
  component: HouseholdHelperPreview,
} satisfies Meta<typeof HouseholdHelperPreview>
export default meta
type Story = StoryObj<typeof meta>
export const Preview: Story = {}
