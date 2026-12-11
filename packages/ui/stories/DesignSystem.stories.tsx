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

import styles from './DesignSystem.module.css'

const meta = {
  title: 'Foundations/Design System 3.0',
  component: PillButton,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof PillButton>
export default meta
type Story = StoryObj<typeof meta>
function SharedControls() {
  const [mode, setMode] = useState('system')
  const [checked, setChecked] = useState(false)
  return (
    <div className={styles.overview}>
      <header>
        <p className="text-label-medium text-on-surface-variant">useCloudOS · Material You</p>
        <h1 className="text-headline-small font-semibold">Shared controls</h1>
      </header>
      <div className={styles.columns}>
        <section className={`${styles.group} space-y-4`}>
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
          <div className={styles['quick-grid']}>
            <QuickSettingTile icon="palette" label="Appearance" detail="System" active />
            <QuickSettingTile icon="settings" label="Settings" />
          </div>
        </section>
        <section className={`${styles.group} space-y-4`}>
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
          <Skeleton className={styles.skeleton} />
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
    <div className={`${styles['visual-example']} space-y-4`}>
      <h1 className="text-title-large font-semibold">Decorative selection</h1>
      <SegmentedControl
        label="Preview style"
        value={mode}
        onChange={setMode}
        options={[
          {
            value: 'light',
            label: 'Solid',
            visual: <span className={styles.preview} />,
          },
          {
            value: 'dark',
            label: 'Outline',
            visual: <span className={`${styles.preview} ${styles['preview-outline']}`} />,
          },
          {
            value: 'system',
            label: 'Split',
            visual: <span className={`${styles.preview} ${styles['preview-split']}`} />,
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
        <div className={styles['menu-target']}>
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
          <AlertDialog.Overlay className={styles.overlay} />
          <AlertDialog.Content className={styles.dialog}>
            <AlertDialog.Title className="text-title-large font-semibold">
              Remove this item?
            </AlertDialog.Title>
            <AlertDialog.Description>
              Demonstration only. Nothing will be removed.
            </AlertDialog.Description>
            <div className={styles['dialog-actions']}>
              <AlertDialog.Cancel asChild>
                <PillButton>Cancel</PillButton>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <PillButton tone="danger">Remove</PillButton>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  ),
}
