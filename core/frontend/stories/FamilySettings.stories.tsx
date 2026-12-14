import type { Meta, StoryObj } from '@storybook/react-vite'

import { FamilySettingsFixture } from './family-settings/FamilySettingsFixture'

const meta = {
  title: 'Settings/Family (synthetic)',
  component: FamilySettingsFixture,
} satisfies Meta<typeof FamilySettingsFixture>
export default meta
export const Preview: StoryObj<typeof meta> = {}
