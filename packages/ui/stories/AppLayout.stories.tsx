import type { Meta, StoryObj } from '@storybook/react-vite'
import { AppLayout, Button, TonalSurface } from '@usecloud/ui'

const meta = {
  title: 'Foundations/App layout',
  component: AppLayout,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof AppLayout>
export default meta
type Story = StoryObj<typeof meta>

function NamedPanel({ title }: { title: string }) {
  return (
    <TonalSurface className="grid gap-2">
      <h2 className="text-title-medium font-semibold">{title}</h2>
      {['Family', 'Home & bills', 'Photos'].map((label) => (
        <Button key={label} tone="quiet" className="justify-start">
          {label}
        </Button>
      ))}
    </TonalSurface>
  )
}

export const AllSlots: Story = {
  args: {
    bodyLabel: 'Documents',
    children: (
      <TonalSurface className="grid gap-2">
        <h2 className="text-title-medium font-semibold">Documents</h2>
        {Array.from({ length: 16 }, (_, index) => (
          <p key={index}>Synthetic document {index + 1}</p>
        ))}
      </TonalSurface>
    ),
    header: <TonalSurface>Application-owned header</TonalSurface>,
    startSidebar: <NamedPanel title="Folders" />,
    startSidebarLabel: 'Folders',
    bodyHeader: <Button tone="primary">Create document</Button>,
    bodyFooter: <TonalSurface>16 documents</TonalSurface>,
    endSidebar: <NamedPanel title="Details" />,
    endSidebarLabel: 'Details',
    footer: <TonalSurface>Application status</TonalSurface>,
  },
  decorators: [
    (Story) => (
      <div className="h-[min(48rem,85dvh)] min-h-0 bg-window-surface">
        <Story />
      </div>
    ),
  ],
}
export const BodyOnly: Story = {
  args: {
    bodyLabel: 'Documents',
    children: <TonalSurface>Body only — no dummy chrome or sidebars.</TonalSurface>,
  },
}
