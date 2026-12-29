import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button, SelectField, TextField } from '@usecloud/ui'
import { Dialog, DialogFrame } from '@usecloud/ui/overlays'

const meta = { title: 'Controls/Fields' } satisfies Meta
export default meta
export const Native: StoryObj<typeof meta> = {
  render: () => (
    <div className="grid max-w-md gap-4">
      <TextField variant="filled" label="Name" defaultValue="Archive" hint="Visible to your team" />
      <SelectField label="Location" defaultValue="local">
        <option value="local">Local</option>
        <option value="shared">Shared</option>
      </SelectField>
      <TextField variant="filled" label="Folder" error="Choose a different folder" required />
      <SelectField label="Access" disabled>
        <option>Read only</option>
      </SelectField>
      <Dialog.Root>
        <Dialog.Trigger asChild>
          <Button>Review</Button>
        </Dialog.Trigger>
        <DialogFrame
          title="Review changes"
          description="Check the name before continuing."
          actions={
            <Dialog.Close asChild>
              <Button tone="quiet">Cancel</Button>
            </Dialog.Close>
          }
        >
          <TextField variant="filled" label="New name" defaultValue="Archive" />
        </DialogFrame>
      </Dialog.Root>
    </div>
  ),
}

export const Outlined: StoryObj<typeof meta> = {
  render: () => (
    <div className="grid max-w-md gap-4">
      <TextField variant="outlined" label="Team name" />
      <SelectField variant="outlined" label="Access">
        <option>Read only</option>
      </SelectField>
      <div className="flex flex-wrap gap-2">
        <Button tone="primary">Apply</Button>
        <Button tone="tonal">Preview</Button>
        <Button tone="outlined">Reset</Button>
        <Button tone="elevated">Open</Button>
        <Button tone="quiet">Cancel</Button>
      </div>
    </div>
  ),
}
