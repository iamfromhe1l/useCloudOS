import '@usecloud/theme/css'
import '@usecloud/ui/css'
import './host.css'

import { type ApplicationElement, type HostContext } from '@usecloud/app-sdk'
import { registerReactApplication } from '@usecloud/app-sdk/react'
import { AppLayout, Button, buttonClassName, PortalProvider, TonalSurface } from '@usecloud/ui'
import { Popover, PopoverContent } from '@usecloud/ui/overlays'
import { SegmentedControl, Switch } from '@usecloud/ui/selection'
import { useState } from 'react'

import uiCss from '../../dist/style.css?raw'
import appCss from './shadow.css?raw'

const query = new URLSearchParams(location.search)
const dark = query.get('mode') !== 'light'
const both =
  query.get('slots') !== 'body' && query.get('slots') !== 'end' && query.get('slots') !== 'start'
const start = both || query.get('slots') === 'start'
const end = both || query.get('slots') === 'end'
const full = start || end

function Sections({ title }: { title: string }) {
  return (
    <section className="fixture-panel">
      <h2>{title}</h2>
      {Array.from({ length: 12 }, (_, index) => (
        <Button key={index} tone="quiet">
          {title} {index + 1}
        </Button>
      ))}
    </section>
  )
}

function Application({ portalContainer }: { portalContainer: HTMLElement }) {
  const [count, setCount] = useState(0)
  const [choice, setChoice] = useState('list')
  const [checked, setChecked] = useState(false)
  const [selected, setSelected] = useState(false)
  return (
    <PortalProvider container={portalContainer}>
      <AppLayout
        aria-label="Fixture layout"
        bodyLabel="Content"
        startSidebarLabel="Folders"
        endSidebarLabel="Details"
        header={
          full && (
            <div className="fixture-bar">
              <h1>Independent workspace</h1>
              <Button tone="primary" onClick={() => setCount(count + 1)}>
                Primary action
              </Button>
            </div>
          )
        }
        startSidebar={start && <Sections title="Folders" />}
        bodyHeader={
          full && (
            <div className="fixture-bar">
              <h2>Documents</h2>
              <SegmentedControl
                label="View"
                value={choice}
                onChange={setChoice}
                options={[
                  { value: 'list', label: 'List' },
                  { value: 'grid', label: 'Grid' },
                ]}
              />
            </div>
          )
        }
        endSidebar={end && <Sections title="Details" />}
        bodyFooter={
          full && (
            <div className="fixture-bar">
              <span>Selection count: {count}</span>
              <Button onClick={() => setCount(0)}>Clear</Button>
            </div>
          )
        }
        footer={
          full && (
            <div className="fixture-bar">
              <span>Fixture only</span>
              <Button tone="quiet">Footer action</Button>
            </div>
          )
        }
      >
        <TonalSurface className="fixture-content" data-geometry="panel">
          <h2>Content area</h2>
          {query.has('polish') && (
            <div className="fixture-action-pair">
              <Button tone="primary" shape="control" className="fixture-action">
                Install
              </Button>
              <a
                href="#fixture"
                className={buttonClassName({
                  tone: 'neutral',
                  shape: 'control',
                  className: 'fixture-action',
                })}
              >
                Open
              </a>
            </div>
          )}
          <div className="fixture-inset" data-geometry="inner">
            <p>Adjacent inset geometry</p>
            <Button tone="primary" onClick={() => setCount(count + 1)}>
              Count {count}
            </Button>
            <Popover.Root>
              <Popover.Trigger asChild>
                <Button>Open details</Button>
              </Popover.Trigger>
              <PopoverContent aria-label="Fixture details">
                <p>Inside this app's portal</p>
                <Popover.Close asChild>
                  <Button>Close details</Button>
                </Popover.Close>
              </PopoverContent>
            </Popover.Root>
            <Switch label="Example switch" checked={checked} onCheckedChange={setChecked} />
            <Button
              className="uc-selectable"
              aria-pressed={selected}
              onClick={() => setSelected(!selected)}
            >
              Selectable action
            </Button>
          </div>
          {Array.from({ length: 18 }, (_, index) => (
            <p key={index}>
              Synthetic document {index + 1} {'long-value-'.repeat(8)}
            </p>
          ))}
          <Button tone="quiet">Last content action</Button>
        </TonalSurface>
      </AppLayout>
    </PortalProvider>
  )
}

document.documentElement.dataset.theme = dark ? 'dark' : 'light'
document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
if (query.has('rtl')) document.documentElement.dir = 'rtl'
if (query.has('legacy')) document.documentElement.classList.add('legacy-host')

const element = 'usecloud-geometry-fixture-v0-1-0'
registerReactApplication({ element, Application, styles: uiCss + appCss })
const host: HostContext = {
  version: 1,
  applicationId: 'geometry-fixture',
  route: '/',
  permissions: [],
  styles: [],
  theme: { mode: dark ? 'dark' : 'light' },
  navigation: { open: () => {}, setRoute: () => {} },
  notifications: { push: async () => {} },
  events: { subscribe: () => () => {} },
}
function mount() {
  const app = document.createElement(element) as ApplicationElement
  app.host = host
  document.querySelector('#host')!.append(app)
}
mount()
// Test-only controls outside the app; deliberately no Core internals or real requests.
const controls = document.createElement('div')
controls.className = 'host-controls'
const remount = document.createElement('button')
remount.textContent = 'Remount fixture'
remount.addEventListener('click', () => {
  document.querySelector(element)?.remove()
  setTimeout(mount, 0)
})
controls.append(remount)
document.body.prepend(controls)
