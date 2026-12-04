import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { OperationHistoryRow } from '../src/index'

describe('OperationHistoryRow', () => {
  it('preserves list semantics, caller text, and machine-readable time', () => {
    render(
      <ol>
        <OperationHistoryRow
          trailing={<time dateTime="2026-12-04T12:00:00Z">04/12/2026 12:00</time>}
          detail={<p>Previous version is available</p>}
        >
          Rolled back
        </OperationHistoryRow>
      </ol>,
    )
    const row = within(screen.getByRole('list')).getByRole('listitem')
    expect(row).toHaveTextContent('Rolled back')
    expect(within(row).getByText('04/12/2026 12:00')).toHaveAttribute(
      'dateTime',
      '2026-12-04T12:00:00Z',
    )
    expect(within(row).getByText('Previous version is available')).toBeVisible()
    expect(within(row).queryByRole('status')).not.toBeInTheDocument()
  })
})
