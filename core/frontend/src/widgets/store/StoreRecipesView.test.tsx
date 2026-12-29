import note from '@material-symbols/svg-400/rounded/sticky_note_2.svg'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { StoreRecipesView } from './StoreRecipesView'

it('has an explicit unavailable collection state when no local recipes are supplied', () => {
  render(<StoreRecipesView back={vi.fn()} recipes={[]} />)
  expect(screen.getByText('No local recipes')).toBeVisible()
  expect(screen.getByRole('button', { name: 'All applications' })).toHaveFocus()
})

it('renders invalid declared metadata without presenting it as a valid recipe', async () => {
  render(
    <StoreRecipesView
      back={vi.fn()}
      recipes={[{ id: 'sample', label: 'Sample collection', source: { schemaVersion: 2 } }]}
    />,
  )
  expect(screen.getByText('No recipe selected')).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Sample collection' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Recipe not available')
  expect(screen.queryByRole('button', { name: /install/i })).not.toBeInTheDocument()
})

it('keeps exact upstream tags and license links outside package review', async () => {
  const user = userEvent.setup()
  render(<StoreRecipesView back={vi.fn()} />)
  const projects = screen.getByRole('region', { name: 'Upstream projects' })
  expect(projects).toHaveTextContent('Not ready to install')
  expect(projects.querySelector('button, form, input, iframe, picture, [srcset]')).toBeNull()
  const rows = projects.querySelectorAll('details')
  expect(rows).toHaveLength(5)
  const images = projects.querySelectorAll('img')
  expect(images).toHaveLength(1)
  expect(images[0]).toHaveAttribute('src', note)
  expect(images[0]).toHaveAttribute('alt', '')
  expect(rows[4]!.querySelector('summary img')).toBe(images[0])
  const expected = [
    ['immich-app/immich', 'v4.0.1', 'AGPL-3.0', 'Valkey'],
    ['paperless-ngx/paperless-ngx', 'v3.6.3', 'GPL-3.0', 'PostgreSQL and Valkey'],
    ['syncthing/syncthing', 'v2.2.0', 'MPL-2.0', 'Device keys'],
    ['jellyfin/jellyfin', 'v12.4', 'GPL-2.0', 'read-only library'],
    [
      'usememos/memos',
      '26.11.3',
      'MIT',
      'Proposed private SQLite data. No Shared or Family folders.',
    ],
  ] as const
  for (const [index, [repo, tag, license, requirement]] of expected.entries()) {
    const row = rows[index]!
    await user.click(row.querySelector('summary')!)
    expect(row.open).toBe(true)
    expect(row).toHaveTextContent(requirement)
    if (repo === 'paperless-ngx/paperless-ngx') expect(row).not.toHaveTextContent('SQLite')
    if (repo === 'usememos/memos') {
      expect(row.querySelector('summary')).toHaveTextContent('Memos')
      expect(row).toHaveTextContent(
        'One service with its own Memos login. LAN access off by default.',
      )
    }
    expect(row).toHaveTextContent(license)
    const root = 'https://github.com/' + repo
    const links = Array.from(row.querySelectorAll('a'))
    expect(links.map((a) => a.href)).toEqual([
      root + '/tree/' + tag,
      root + '/releases/tag/' + tag,
      root + '/blob/' + tag + '/LICENSE',
    ])
    for (const link of links) {
      expect(link.rel).toBe('noopener noreferrer')
      expect(link).toHaveAttribute('referrerpolicy', 'no-referrer')
    }
  }
  expect(projects).not.toHaveTextContent('12.4.0')
  await user.click(screen.getByRole('button', { name: 'Shared files and recovery' }))
  expect(projects).not.toBeInTheDocument()
})
