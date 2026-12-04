import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { OperationProgress } from '../src/index'

describe('OperationProgress', () => {
  it('presents a named measured bar and one phase announcement', () => {
    render(<OperationProgress label="Reading staged data" value={0} detail="0 of 100 bytes" />)

    expect(screen.getByRole('status')).toHaveTextContent('Reading staged data')
    expect(screen.getByRole('progressbar', { name: 'Reading staged data' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    )
    expect(screen.getByText('0 of 100 bytes')).toBeVisible()
  })

  it.each([undefined, NaN, Infinity])('reports unknown progress once (%s)', (value) => {
    const { container } = render(<OperationProgress label="Updating application…" value={value} />)

    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Updating application…')
    expect(within(status).queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(container.querySelector('[aria-valuenow]')).toBeNull()
  })
})
