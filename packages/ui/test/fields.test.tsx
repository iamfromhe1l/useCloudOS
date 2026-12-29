import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { expect, it } from 'vitest'

import { Button, Field, PillButton, PortalProvider, SelectField, TextField } from '../src'
import { Dialog, DialogFrame } from '../src/overlays'

it('keeps native editing state and existing descriptions during validation', async () => {
  expect(Button).toBe(PillButton)
  const input = createRef<HTMLInputElement>()
  const form = (error?: string) => (
    <>
      <p id="context">Public</p>
      <TextField
        ref={input}
        id="name"
        label="Name"
        hint="Required"
        aria-describedby="context"
        error={error}
      />
    </>
  )
  const view = render(form())
  const name = screen.getByRole('textbox', { name: 'Name' })
  expect(input.current).toBe(name)
  await userEvent.type(name, 'alpha')
  view.rerender(form('Taken'))
  expect(name).toHaveFocus()
  expect(name).toHaveValue('alpha')
  expect(name).toHaveAccessibleDescription('Public Taken Required')
  expect(name).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('alert')).toHaveTextContent('Taken')
  view.rerender(form())
  expect(name).not.toHaveAttribute('aria-invalid')
  expect(name).toHaveAccessibleDescription('Public Required')
})

it('uses native selection, disabled and form submission semantics', async () => {
  render(
    <form aria-label="Preferences">
      <Field label="Notes">{(control) => <textarea {...control} />}</Field>
      <SelectField label="Location" name="path" defaultValue="a" required>
        <option value="a">First</option>
        <option value="b">Second</option>
      </SelectField>
      <SelectField label="Owner" name="owner" disabled>
        <option>User</option>
      </SelectField>
      <Button>Save</Button>
    </form>,
  )
  const location = screen.getByLabelText('Location')
  expect(location).toBeRequired()
  await userEvent.tab()
  expect(screen.getByLabelText('Notes')).toHaveFocus()
  await userEvent.tab()
  expect(location).toHaveFocus()
  await userEvent.selectOptions(location, 'b')
  expect(screen.getByRole('option', { selected: true, name: 'Second' })).toBeVisible()
  await userEvent.tab()
  expect(screen.getByRole('button')).toHaveFocus()
  expect(screen.getByLabelText('Owner')).toBeDisabled()
  expect(screen.getByRole('form')).toHaveFormValues({ path: 'b', owner: 'User' })
  expect(new FormData(screen.getByRole<HTMLFormElement>('form')).has('owner')).toBe(false)
})

it('mounts into the supplied portal and restores focus on Escape', async () => {
  const portal = document.createElement('div')
  document.body.append(portal)
  try {
    render(
      <PortalProvider container={portal}>
        <Dialog.Root>
          <Dialog.Trigger>Open</Dialog.Trigger>
          <DialogFrame title="Review" description="Check name">
            <TextField label="Name" />
            <Dialog.Close>Cancel</Dialog.Close>
          </DialogFrame>
        </Dialog.Root>
      </PortalProvider>,
    )
    const trigger = screen.getByRole('button')
    await userEvent.click(trigger)
    const dialog = await within(portal).findByRole('dialog', { name: 'Review' })
    expect(dialog).toHaveAccessibleDescription('Check name')
    expect(within(dialog).getByRole('textbox')).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(dialog).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  } finally {
    portal.remove()
  }
})
