import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { AppLayout } from '../src'

describe('opt-in AppLayout', () => {
  it('renders only the body when optional slots are absent or false', () => {
    render(
      <AppLayout header={false} startSidebar={null} footer={[]} aria-label="Workspace">
        <button>Body action</button>
      </AppLayout>,
    )
    expect(screen.getAllByRole('region')).toHaveLength(1)
    expect(
      within(screen.getByRole('region', { name: 'Application content' })).getByRole('button'),
    ).toBeVisible()
    expect(screen.getByLabelText('Workspace').querySelector('[data-sidebars]')).toHaveAttribute(
      'data-sidebars',
      'none',
    )
  })

  it('preserves semantic DOM and keyboard order, including RTL', async () => {
    render(
      <AppLayout
        dir="rtl"
        aria-label="Workspace"
        header={<button>Header</button>}
        startSidebar={<button>Start</button>}
        startSidebarLabel="Folders"
        bodyHeader={<button>Body header</button>}
        bodyLabel="Documents"
        bodyFooter={<button>Body footer</button>}
        endSidebar={<button>End</button>}
        endSidebarLabel="Details"
        footer={<button>Footer</button>}
      >
        <button>Body</button>
      </AppLayout>,
    )
    expect(screen.getByLabelText('Workspace')).toHaveAttribute('dir', 'rtl')
    expect(screen.getByRole('region', { name: 'Folders' })).toBeVisible()
    expect(screen.getByRole('region', { name: 'Details' })).toBeVisible()
    const order = [
      'Header',
      'Folders',
      'Start',
      'Body header',
      'Documents',
      'Body',
      'Body footer',
      'Details',
      'End',
      'Footer',
    ]
    for (const name of order) {
      await userEvent.tab()
      expect(document.activeElement).toHaveAccessibleName(name)
    }
  })
  it('keeps discovery, inventory and detail regions in keyboard reading order', async () => {
    render(
      <AppLayout
        profile="inventory-detail"
        navigationSidebar={<button>Filter</button>}
        startSidebar={<button>Item</button>}
        startSidebarLabel="Inventory"
        bodyLabel="Detail"
      >
        <button>Open details</button>
      </AppLayout>,
    )
    for (const name of [
      'Inventory controls',
      'Filter',
      'Inventory',
      'Item',
      'Detail',
      'Open details',
    ]) {
      await userEvent.tab()
      expect(document.activeElement).toHaveAccessibleName(name)
    }
  })
})
