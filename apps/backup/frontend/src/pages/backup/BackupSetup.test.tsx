// @vitest-environment jsdom
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'

import { BackupSetup } from './BackupSetup'

it('requires an explicit destination after losing the selected drive', () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const save = vi.fn()
  const show = (available: boolean) =>
    flushSync(() =>
      root.render(
        <BackupSetup className="" pending={false} mediaConfigured={available} onSave={save} />,
      ),
    )
  show(true)
  const source = host.querySelector('input[required]')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
    source,
    ' report ',
  )
  flushSync(() => source.dispatchEvent(new Event('input', { bubbles: true })))
  const select = host.querySelectorAll('select')[1]
  function choose(value: string) {
    select.value = value
    flushSync(() => select.dispatchEvent(new Event('change', { bubbles: true })))
  }
  const submit = () =>
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  choose('media')
  expect(host.textContent).toContain('on the configured backup drive')
  for (const available of [false, true]) {
    show(available)
    expect(select.value).toBe('')
    expect(host.querySelector('button')!.disabled).toBe(true)
    expect(host.textContent).not.toContain('Will protect')
    submit()
    expect(save).not.toHaveBeenCalled()
  }
  choose('local')
  submit()
  expect(save).toHaveBeenCalledWith({
    name: '',
    source: ' report ',
    sourceKind: 'file',
    destination: 'local',
  })
  root.unmount()
})
