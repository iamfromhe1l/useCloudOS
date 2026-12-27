export const manifest = {
  apiVersion: 'usecloud.io/v1',
  kind: 'App',
  metadata: {
    id: 'oci-fixture',
    name: 'OCI Fixture',
    version: '1.0.0',
    description: 'A synthetic OCI background application.',
    author: 'Fixture',
  },
  platform: { minVersion: '0.1.0', hostVersion: 1 },
  runtime: {
    type: 'container',
    image: 'fixture.invalid/app@sha256:' + 'a'.repeat(64),
    internalPort: 8080,
  },
  permissions: ['storage.app-data'],
  navigation: { desktop: true, dock: false, icon: 'apps', colorRole: 'tertiary' },
}
export const candidate = { manifest, digest: 'reviewed-oci-fixture', trust: 'verified' }
// Core registers a failed start with this generic lastError, not the engine's diagnostic.
export const diagnostic = 'Application service failed to start'
