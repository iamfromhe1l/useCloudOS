import type { Meta, StoryObj } from '@storybook/react-vite'

import { StoreRecipesView } from '@/widgets/store/StoreRecipesView'

const meta = { title: 'Catalog/Store recipes states', component: StoreRecipesView } satisfies Meta<
  typeof StoreRecipesView
>
export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = { args: { back: () => {}, recipes: [] } }
export const Invalid: Story = {
  args: {
    back: () => {},
    recipes: [{ id: 'sample', label: 'Sample collection', source: { schemaVersion: 2 } }],
  },
}
