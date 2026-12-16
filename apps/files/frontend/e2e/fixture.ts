import '../src/main'

import type { ApplicationElement } from '@usecloud/app-sdk'
import { applyThemeVariables, createThemeVariables } from '@usecloud/theme'

import styles from '../src/style.css?url'

const params = new URLSearchParams(location.search)
const mode = params.get('theme') === 'light' ? 'light' : 'dark'
const seed = params.get('seed') === 'moss' ? '#a7c957' : '#7659ab'
applyThemeVariables(document.documentElement, await createThemeVariables(seed, mode), mode, seed)

const el = document.createElement('usecloud-files-v0-7-0') as ApplicationElement
el.host = {
  version: 1,
  applicationId: 'files',
  route: '/',
  permissions: [
    'storage.shared.read',
    ...(params.has('readonly') ? [] : ['storage.shared.write']),
    ...(params.has('family') ? ['files.family'] : []),
  ],
  theme: { mode },
  styles: [styles],
  navigation: { open() {}, setRoute() {} },
  notifications: { async push() {} },
  events: { subscribe: () => () => {} },
}
document.body.append(el)
