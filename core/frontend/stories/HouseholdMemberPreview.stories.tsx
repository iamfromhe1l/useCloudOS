import type { Meta, StoryObj } from '@storybook/react-vite'

import { HouseholdMemberPreview } from './household-member-preview/HouseholdMemberPreview'

const meta = {
  title: 'Prototype/Family member preview',
  component: HouseholdMemberPreview,
} satisfies Meta<typeof HouseholdMemberPreview>

export default meta
type Story = StoryObj<typeof meta>
export const Preview: Story = {}
