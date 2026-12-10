import type { Meta, StoryObj } from '@storybook/react-vite'

import { HouseholdFileLocation } from './household-file-location/HouseholdFileLocation'

const meta = {
  title: 'Prototype/Where is my file',
  component: HouseholdFileLocation,
} satisfies Meta<typeof HouseholdFileLocation>
export default meta
type Story = StoryObj<typeof meta>
export const Preview: Story = {}
