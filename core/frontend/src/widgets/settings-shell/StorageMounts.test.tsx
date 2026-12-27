import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { StorageMounts } from './StorageMounts'

const root = {
  mount_point: '/',
  filesystem: 'ext4',
  total_bytes: 100,
  available_bytes: 45,
  used_bytes: 50,
  usage_percent: 50,
}
const data = { ...root, mount_point: '/data' }

it('does not infer a mount relationship from identical legacy rows', () => {
  render(<StorageMounts rows={[root, data]} current />)
  expect(screen.getByText(/share a mount is unknown/)).toBeVisible()
  expect(screen.getAllByText('Mode unknown')).toHaveLength(2)
})
it('rejects future values, raw strings and a comparison on the wrong row', () => {
  const future = JSON.parse(
    '{"root_mount_relation":"private-value","mount_mode":"unexpected-mode"}',
  )
  render(
    <StorageMounts
      rows={[
        { ...root, root_mount_relation: 'same' },
        { ...data, ...future },
      ]}
      current
    />,
  )
  expect(screen.getByText(/share a mount is unknown/)).toBeVisible()
  expect(screen.getAllByText('Mode unknown')).toHaveLength(2)
  expect(screen.queryByText(/private-value|unexpected-mode/)).toBeNull()
})
it('requires a root reading and discards advice while unconfirmed', () => {
  const rows = [{ ...data, root_mount_relation: 'different', mount_mode: 'read-only' } as const]
  const { rerender } = render(<StorageMounts rows={rows} current />)
  expect(screen.getByText(/Mounts cannot be compared/)).toBeVisible()
  expect(screen.queryByText(/different mounts/)).toBeNull()
  expect(screen.getByText('Read-only')).toBeVisible()
  rerender(<StorageMounts rows={rows} current={false} />)
  expect(screen.queryByText(/read-only|Mounts cannot/i)).toBeNull()
  expect(screen.getByText(/unconfirmed/)).toBeVisible()
})
