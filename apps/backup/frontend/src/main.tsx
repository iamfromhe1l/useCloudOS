import './style.css'

import { registerReactApplication } from '@usecloud/app-sdk/react'

import { BackupApplication } from '@/app/BackupApplication'
registerReactApplication({
  element: 'usecloud-backup-v0-12-0',
  Application: BackupApplication,
  styles:
    ':host{display:block;height:100%;min-width:0;color:var(--uc-on-surface);font-family:inherit}.usecloud-app-root{height:100%;min-height:0}*,*::before,*::after{box-sizing:border-box}',
})
