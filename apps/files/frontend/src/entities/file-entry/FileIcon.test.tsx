import { render } from '@testing-library/react'
import { expect, it } from 'vitest'

import { FileIcon } from './FileIcon'

it('uses decorative paired theme roles for file types and folders', () => {
  const { container, rerender } = render(<FileIcon name="Reports" directory />)
  const icon = () => container.querySelector('[data-file-tone]')
  expect(icon()).toHaveAttribute('data-file-tone', 'primary')
  expect(icon()).toHaveAttribute('aria-hidden', 'true')
  expect(icon()).toHaveClass('bg-primary-container', 'text-on-primary-container')
  rerender(<FileIcon name="Insurance.pdf" directory={false} />)
  expect(icon()).toHaveClass('bg-secondary-container', 'text-on-secondary-container')
  rerender(<FileIcon name="Kitchen.jpg" directory={false} />)
  expect(icon()).toHaveClass('bg-tertiary-container', 'text-on-tertiary-container')
  rerender(<FileIcon name="Notes.txt" directory={false} />)
  expect(icon()).toHaveClass('bg-surface-container-highest', 'text-on-surface')
})
