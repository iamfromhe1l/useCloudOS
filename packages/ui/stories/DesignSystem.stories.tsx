import type { Meta, StoryObj } from '@storybook/react-vite'
import {
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  InfoRow,
  MetricWidget,
  PillButton,
  Progress,
  QuickSettingTile,
  Skeleton,
  Spinner,
  StatusChip,
  TextField,
  TonalSurface,
} from '@usecloud/ui'
import {
  AlertDialog,
  ContextMenu,
  ContextMenuContent,
  DropdownMenu,
  MenuContent,
  menuItemClass,
  Popover,
  PopoverContent,
} from '@usecloud/ui/overlays'
import { SegmentedControl, Switch } from '@usecloud/ui/selection'
import { useState } from 'react'

const meta = {
  title: 'Foundations/Design System 3.0',
  component: PillButton,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof PillButton>
export default meta
type Story = StoryObj<typeof meta>
function SharedControls() {
  const [mode, setMode] = useState('system')
  const [checked, setChecked] = useState(false)
  return (
    <div className="grid max-w-5xl gap-5 text-on-window-surface">
      <header>
        <p className="text-label-medium text-on-surface-variant">useCloudOS · Material You</p>
        <h1 className="text-headline-small font-semibold">Shared controls</h1>
      </header>
      <div className="grid gap-4 expanded:grid-cols-2">
        <section className="min-w-0 space-y-4 rounded-shape-large bg-window-surface p-4">
          <h2 className="text-title-large font-semibold">Actions & selection</h2>
          <div className="flex flex-wrap items-center gap-2">
            <PillButton tone="primary" icon={<Icon name="upload" className="size-5" />}>
              Upload
            </PillButton>
            <PillButton icon={<Icon name="add" className="size-5" />}>New folder</PillButton>
            <IconButton
              label="Object options"
              icon={<Icon name="moreHoriz" className="size-5" />}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <PillButton tone="quiet">Details</PillButton>
            <PillButton tone="danger">Remove</PillButton>
            <PillButton disabled>Unavailable</PillButton>
            <PillButton disabled>
              <Spinner /> Pending
            </PillButton>
          </div>
          <TextField label="Find a document" placeholder="Search files" />
          <SegmentedControl
            label="Theme"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
              { value: 'system', label: 'System' },
            ]}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Reduce transparency</span>
            <Switch label="Reduce transparency" checked={checked} onCheckedChange={setChecked} />
          </div>
          <div className="grid gap-2 medium:grid-cols-2">
            <QuickSettingTile icon="palette" label="Appearance" detail="System" active />
            <QuickSettingTile icon="settings" label="Settings" />
          </div>
        </section>
        <section className="min-w-0 space-y-4 rounded-shape-large bg-window-surface p-4">
          <h2 className="text-title-large font-semibold">State & feedback</h2>
          <MetricWidget
            icon="hardDrive"
            label="Data space"
            value="30 GiB"
            detail="Free space · synthetic example"
            tone="secondary"
          />
          <div className="flex flex-wrap gap-2">
            <StatusChip tone="success">Completed</StatusChip>
            <StatusChip tone="warning">Recovery not verified</StatusChip>
            <StatusChip tone="error">Failed</StatusChip>
            <StatusChip>Unknown</StatusChip>
          </div>
          <Progress value={42} label="Upload progress" />
          <ErrorState
            title="Unable to load"
            message="The last value remains unavailable."
            action={<PillButton tone="quiet">Retry</PillButton>}
          />
          <EmptyState title="No files yet" message="Choose a document when you're ready." />
          <Skeleton className="h-8" />
        </section>
      </div>
      <TonalSurface>
        <dl>
          <InfoRow label="Long value" value={'Long-technical-value-'.repeat(12)} mono />
        </dl>
      </TonalSurface>
    </div>
  )
}
export const Overview: Story = { render: () => <SharedControls /> }
function VisualSelectionExample() {
  const [mode, setMode] = useState('system')
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-title-large font-semibold">Decorative selection</h1>
      <SegmentedControl
        label="Preview style"
        value={mode}
        onChange={setMode}
        options={[
          {
            value: 'light',
            label: 'Solid',
            visual: (
              <span className="block h-20 rounded-shape-medium border border-outline bg-surface-container-highest" />
            ),
          },
          {
            value: 'dark',
            label: 'Outline',
            visual: <span className="block h-20 rounded-shape-medium bg-secondary-container" />,
          },
          {
            value: 'system',
            label: 'Split',
            visual: (
              <span className="grid h-20 grid-cols-2 overflow-hidden rounded-shape-medium border border-outline">
                <span className="bg-surface-container-highest" />
                <span className="bg-secondary-container" />
              </span>
            ),
          },
        ]}
      />
    </div>
  )
}
export const VisualSelection: Story = { render: () => <VisualSelectionExample /> }
export const ObjectMenus: Story = {
  render: () => (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div className="rounded-shape-large bg-surface-container p-8">
          <p className="mb-4">Right-click here, or use the action menu.</p>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <PillButton>Object actions</PillButton>
            </DropdownMenu.Trigger>
            <MenuContent>
              <DropdownMenu.Item className={menuItemClass}>Open</DropdownMenu.Item>
              <DropdownMenu.Item disabled className={menuItemClass}>
                Unavailable
              </DropdownMenu.Item>
            </MenuContent>
          </DropdownMenu.Root>
        </div>
      </ContextMenu.Trigger>
      <ContextMenuContent>
        <ContextMenu.Item className={menuItemClass}>Open</ContextMenu.Item>
        <ContextMenu.Item className={menuItemClass + ' text-error'}>Remove</ContextMenu.Item>
      </ContextMenuContent>
    </ContextMenu.Root>
  ),
}
export const Popups: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Popover.Root>
        <Popover.Trigger asChild>
          <PillButton>Details popover</PillButton>
        </Popover.Trigger>
        <PopoverContent aria-label="Local details">
          <h2 className="text-title-medium">Local details</h2>
          <p className="mt-2 text-body-small">A focused transient surface.</p>
        </PopoverContent>
      </Popover.Root>
      <AlertDialog.Root>
        <AlertDialog.Trigger asChild>
          <PillButton tone="danger">Confirm removal</PillButton>
        </AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 bg-scrim/60" />
          <AlertDialog.Content className="fixed top-1/2 left-1/2 max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-auto rounded-shape-extra-large bg-window-surface p-6 text-on-window-surface">
            <AlertDialog.Title>Remove this item?</AlertDialog.Title>
            <AlertDialog.Description>
              Demonstration only. Nothing will be removed.
            </AlertDialog.Description>
            <AlertDialog.Cancel asChild>
              <PillButton>Cancel</PillButton>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <PillButton tone="danger">Remove</PillButton>
            </AlertDialog.Action>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  ),
}
