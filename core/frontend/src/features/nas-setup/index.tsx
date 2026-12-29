import type { ReactNode, RefObject } from 'react'
import { Link } from 'react-router-dom'

import type { InstalledApplication } from '@/entities/application'
import { Icon, type IconName, TonalSurface } from '@/shared/ui'

import { type AppState, appState } from './model'
export { appState, dataMountWarning, setupNeeded, storageHint } from './model'

const manage = '/settings?section=apps'
const storageRoute = '/settings?section=storage'
const store = '/store'

function Step({
  title,
  hint,
  icon,
  to,
  primary,
  label,
}: {
  title: string
  hint: string
  icon: IconName
  to?: string
  primary?: boolean
  label?: string
}) {
  const content = (
    <>
      <span
        className={
          'grid size-11 shrink-0 place-items-center rounded-shape-pill ' +
          (primary
            ? 'bg-primary text-on-primary'
            : 'bg-secondary-container text-on-secondary-container')
        }
      >
        <Icon name={icon} className="size-6" />
      </span>
      <span className="min-w-0 flex-1 space-y-0.5">
        <span className="block text-body-medium font-semibold">{title}</span>
        <span className="block text-label-medium">{hint}</span>
      </span>
      {to && <Icon name="chevronRight" className="size-5 shrink-0" />}
    </>
  )
  const style =
    'flex min-w-0 items-center gap-2 rounded-shape-panel-inner p-2 @xl:gap-3 [overflow-wrap:anywhere] ' +
    (primary
      ? 'bg-primary-container text-on-primary-container'
      : 'bg-surface-container-high text-on-surface')
  return to ? (
    <Link
      aria-label={label}
      to={to}
      className={
        style +
        ' hover:outline hover:outline-primary focus-visible:outline-2 focus-visible:outline-focus-ring'
      }
    >
      {content}
    </Link>
  ) : (
    <div className={style}>{content}</div>
  )
}

function task(name: 'Files' | 'Backup', state: AppState) {
  if (state === 'missing')
    return {
      title: name === 'Files' ? 'Find Files in Store' : 'Set up Backup',
      to: store,
      hint: name === 'Files' ? 'Files is not installed.' : 'Find Backup in Store',
      label: name === 'Files' ? 'Find Files in Store' : 'Set up Backup in Store',
    }
  if (state === 'unknown') return { title: name, hint: 'Status unconfirmed' }
  if (state === 'running')
    return { title: name, hint: name === 'Files' ? 'Running' : 'Running · Copy not verified' }
  return {
    title: name,
    hint:
      state === 'restricted'
        ? 'Review access'
        : state === 'installed'
          ? 'Installed · Check status'
          : 'Installed · ' + state,
    to: manage,
  }
}

export function NasSetup({
  apps,
  current,
  storage,
  focus,
  feedback,
}: {
  apps: InstalledApplication[]
  current: boolean
  storage: { hint: string; priority: boolean }
  focus: RefObject<HTMLAnchorElement | null>
  feedback: ReactNode
}) {
  const files = current ? appState(apps, 'files') : 'unknown'
  const backup = current ? appState(apps, 'backup') : 'unknown'
  const checkStorage = storage.priority
  return (
    <TonalSurface
      onFocusCapture={(event) => {
        focus.current = event.target instanceof HTMLAnchorElement ? event.target : null
      }}
      onBlurCapture={() => {
        focus.current = null
      }}
      role="region"
      aria-label="Home setup"
      className="@container col-span-full space-y-2 p-3"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h3 className="text-title-medium font-semibold">
          {apps.length ? 'Continue setup' : 'Set up your cloud'}
        </h3>
        <span className="text-label-medium text-on-surface-variant">Choose what you need</span>
      </header>
      <div className="grid gap-1 @xl:grid-cols-2">
        <Step
          icon="hardDrive"
          title="Review storage"
          hint={storage.hint}
          to={storageRoute}
          primary={checkStorage}
        />
        <Step
          icon="folder"
          {...task('Files', files)}
          primary={!checkStorage && current && files !== 'running' && files !== 'unknown'}
        />
        <Step
          icon="backup"
          {...task('Backup', backup)}
          primary={!checkStorage && files === 'running' && backup !== 'unknown' && current}
        />
        <Step icon="apps" title="Add apps" hint="Browse Store" to={store} />
      </div>
      {feedback}
    </TonalSurface>
  )
}
