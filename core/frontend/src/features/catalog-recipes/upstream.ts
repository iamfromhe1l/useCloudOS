// Editorial release snapshots only. Deliberately no package ID, grant or install state.
type Project = {
  name: string
  task: string
  icon: 'gridView' | 'folder' | 'refresh' | 'playArrow'
  repository: `${string}/${string}`
  tag: '26.11.3' | `v${number}.${number}` | `v${number}.${number}.${number}`
  license: 'MIT' | 'AGPL-3.0' | 'GPL-3.0' | 'MPL-2.0' | 'GPL-2.0'
  blocker: string
  storage: string
  services: string
}

export const upstreamProjects = [
  {
    name: 'Immich',
    task: 'Organize photos and videos',
    icon: 'gridView',
    repository: 'immich-app/immich',
    tag: 'v4.0.1',
    license: 'AGPL-3.0',
    blocker: 'Private service networking is unavailable.',
    storage: 'Separate photo library, server cache, model cache and database.',
    services:
      'The server needs Valkey, PostgreSQL with VectorChord and a protected database password. Machine learning runs separately.',
  },
  {
    name: 'Paperless-ngx',
    task: 'Search scanned documents',
    icon: 'folder',
    repository: 'paperless-ngx/paperless-ngx',
    tag: 'v3.6.3',
    license: 'GPL-3.0',
    blocker: 'Document storage needs multiple private folders.',
    storage: 'Keep originals separate from intake copies and restricted exports.',
    services: 'The web app needs private PostgreSQL and Valkey services.',
  },
  {
    name: 'Syncthing',
    task: 'Sync files between devices',
    icon: 'refresh',
    repository: 'syncthing/syncthing',
    tag: 'v2.2.0',
    license: 'MPL-2.0',
    blocker: 'Peer connections are blocked.',
    storage: 'The required /var/syncthing target is unsupported. Device keys need private storage.',
    services:
      'Device pairing and sync traffic need a separate network policy. Web access alone cannot sync files.',
  },
  {
    name: 'Jellyfin',
    task: 'Stream your media library',
    icon: 'playArrow',
    repository: 'jellyfin/jellyfin',
    tag: 'v12.4',
    license: 'GPL-2.0',
    blocker: 'Media library access is unavailable.',
    storage: 'Separate configuration and cache. A read-only library is required.',
    services: 'One service needs its own web origin. No Store package is available.',
  },
  {
    name: 'Memos',
    task: 'Capture notes and ideas',
    icon: 'gridView',
    repository: 'usememos/memos',
    tag: '26.11.3',
    license: 'MIT',
    blocker: 'Private storage target unsupported. Startup permissions unverified.',
    storage: 'Proposed private SQLite data. No Shared or Family folders.',
    services: 'One service with its own Memos login. LAN access off by default.',
  },
] as const satisfies readonly Project[]
