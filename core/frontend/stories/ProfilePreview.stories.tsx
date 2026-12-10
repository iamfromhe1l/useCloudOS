import type { Meta, StoryObj } from '@storybook/react-vite'

import { ProfilePreview } from '@/features/profile-preview'

const meta = {
  title: 'Catalog/Setup profile preview',
  component: ProfilePreview,
} satisfies Meta<typeof ProfilePreview>
export default meta
type Story = StoryObj<typeof meta>

export const Family: Story = { args: { initialProfileId: 'family' } }
export const HomeServer: Story = { args: { initialProfileId: 'home-server' } }
