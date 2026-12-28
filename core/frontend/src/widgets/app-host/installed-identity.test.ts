import { QueryClient } from '@tanstack/react-query'
import { expect, it } from 'vitest'

import { applicationKeys, type InstalledApplication } from '@/entities/application'

import { currentInstallation } from './installed-identity'

it('rejects a duplicate published between importing and mounting even if the first object is unchanged', () => {
  const client = new QueryClient()
  const app = { manifest: { metadata: { id: 'fixture' } }, digest: 'one' } as InstalledApplication
  const publish = (applications: InstalledApplication[]) =>
    client.setQueryData(applicationKeys.all, { applications, systemApplications: [] })
  publish([app])
  expect(currentInstallation(client, app)).toBe(true)
  publish([app, { ...app, digest: 'two' }])
  expect(currentInstallation(client, app)).toBe(false)
  publish([{ ...app, digest: 'two' }])
  expect(currentInstallation(client, app)).toBe(false)
})
