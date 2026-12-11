import './style.css'

import { registerReactApplication, useAppContext, useHostTheme } from '@usecloud/app-sdk/react'
import { Icon, InfoRow, PillButton, PortalProvider, StatusChip, TonalSurface } from '@usecloud/ui'
import { Popover, PopoverContent } from '@usecloud/ui/overlays'

function Hello({ portalContainer }: { portalContainer: HTMLElement }) {
  const host = useAppContext()
  const theme = useHostTheme()

  return (
    <PortalProvider container={portalContainer}>
      <section
        className="mx-auto max-w-2xl space-y-4 p-4 text-body-medium medium:p-6"
        aria-labelledby="hello-title"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-shape-large bg-tertiary-container text-on-tertiary-container">
            <Icon name="apps" className="size-6" />
          </span>
          <div className="min-w-0">
            <h2 id="hello-title" className="text-title-large font-semibold">
              Your first app
            </h2>
            <p className="text-body-small text-on-surface-variant">
              An independent application in your cloud.
            </p>
          </div>
        </div>
        <TonalSurface className="space-y-3">
          <h3 className="text-title-medium font-semibold">Ready to explore</h3>
          <StatusChip>Frontend only</StatusChip>
          <p className="text-body-medium">
            Hello inherits the desktop theme and uses the shared controls. Open Settings to
            personalize your cloud.
          </p>
          <div className="flex flex-wrap gap-2">
            <PillButton
              tone="primary"
              icon={<Icon name="settings" className="size-5" />}
              onClick={() => host.navigation.open('settings')}
            >
              Open Settings
            </PillButton>
            <Popover.Root>
              <Popover.Trigger asChild>
                <PillButton tone="quiet" icon={<Icon name="info" className="size-5" />}>
                  About this example
                </PillButton>
              </Popover.Trigger>
              <PopoverContent aria-label="About this example">
                <h3 className="text-title-medium font-semibold">App contract</h3>
                <dl className="mt-2">
                  <InfoRow label="Host version" value={host.version} />
                  <InfoRow label="Theme" value={theme.mode} />
                </dl>
                <p className="mt-2 text-body-small text-on-surface-variant">
                  This app has no backend and requests no permissions.
                </p>
                <Popover.Close asChild>
                  <PillButton tone="quiet" className="mt-2">
                    Done
                  </PillButton>
                </Popover.Close>
              </PopoverContent>
            </Popover.Root>
          </div>
        </TonalSurface>
      </section>
    </PortalProvider>
  )
}

registerReactApplication({ element: 'usecloud-hello-v0-1-0', Application: Hello, styles: '' })
