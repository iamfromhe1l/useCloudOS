import { screen } from '@testing-library/react'
import { type PackageMetadata } from '@usecloud/manifest'
import { Dialog } from '@usecloud/ui/overlays'
import { describe, expect, it } from 'vitest'

import { renderPage } from '@/shared/test/render'

import { PackageReview } from './PackageReview'

const candidate: PackageMetadata = {
  manifest: {
    apiVersion: 'usecloud.io/v1',
    kind: 'App',
    metadata: {
      id: 'example',
      name: 'Example',
      version: '1.0.0',
      description: 'Synthetic example',
      author: 'Declared example',
    },
    platform: { minVersion: '0.1.0', hostVersion: 1 },
    runtime: { type: 'external' },
    frontend: { type: 'external', url: 'https://fixture.invalid/' },
    navigation: { desktop: true, dock: false, icon: 'apps', colorRole: 'primary' },
    permissions: [],
  },
  digest: 'fixture',
  trust: 'unsigned',
}
describe('fresh install review', () => {
  it('shows source and unknown resources without linking to an external interface', () => {
    renderPage(
      <Dialog.Root>
        <PackageReview selected={candidate} local={false} />
      </Dialog.Root>,
    )
    expect(screen.getByText('Store catalog')).toBeVisible()
    expect(screen.getByText('Declared example')).toBeVisible()
    expect(screen.getByText('https://fixture.invalid/')).toBeVisible()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('Not reported')).toBeVisible()
    expect(screen.getByText('No permissions requested by this package.')).toBeVisible()
    expect(screen.getByText(/Cancel leaves this review/)).toBeVisible()
  })
})
