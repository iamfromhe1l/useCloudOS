/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { SnapshotSearch } from './SnapshotSearch'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it.each(['cancel', 'limit', 'other'])(
  'keeps keyboard focus when the pending action disappears: %s',
  async (step) => {
    let reply!: (response: Response) => void
    const pending = new Promise<Response>((resolve) => {
      reply = resolve
    })
    const read = vi.fn(() => pending)
    vi.stubGlobal('fetch', read)
    render(
      <>
        <SnapshotSearch
          scope={{ plan: 'home', source: 'Docs', snapshot: 'spring', revision: 'a'.repeat(64) }}
          time="2026-03-01T10:00:00Z"
          canCopy
          busy={false}
          open={vi.fn()}
        />
        <button>Next action</button>
      </>,
    )
    const button = (name: string) => screen.getByRole('button', { name })
    fireEvent.click(button('Search snapshot'))
    const input = screen.getByLabelText('Name or path')
    fireEvent.change(input, { target: { value: 'Notes' } })
    const submit = button('Search')
    submit.focus()
    fireEvent.click(submit)
    expect(document.activeElement).toBe(input)
    const cancel = button('Cancel search')
    cancel.focus()
    if (step === 'cancel') fireEvent.click(cancel)
    if (step === 'other') button('Next action').focus()
    reply(new Response(null, { status: 413 }))
    if (step !== 'cancel') await screen.findByRole('alert')
    expect(document.activeElement).toBe(step === 'other' ? button('Next action') : input)
    expect(read).toHaveBeenCalledTimes(1)
  },
)
