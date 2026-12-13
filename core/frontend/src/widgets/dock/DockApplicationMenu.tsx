import * as Toolbar from '@radix-ui/react-toolbar'
import { DropdownMenu, MenuContent } from '@usecloud/ui/overlays'

import { type Application } from '@/entities/application'
import { ApplicationActionItems } from '@/features/application-actions'
import { Icon, PillButton, Tooltip } from '@/shared/ui'

export function DockApplicationMenu({
  application,
  open,
  onOpenChange,
}: {
  application: Application
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <DropdownMenu.Root open={open} onOpenChange={onOpenChange}>
      <Tooltip label="Application actions">
        <DropdownMenu.Trigger asChild>
          <Toolbar.Button asChild>
            <PillButton iconOnly tone="quiet" aria-label="Application actions">
              <Icon name="moreHoriz" className="size-5" />
            </PillButton>
          </Toolbar.Button>
        </DropdownMenu.Trigger>
      </Tooltip>
      <MenuContent data-shell-switcher-menu side="top" align="end">
        <DropdownMenu.Label className="px-3 py-2 text-label-medium text-on-surface-variant">
          {application.name}
        </DropdownMenu.Label>
        <ApplicationActionItems application={application} />
      </MenuContent>
    </DropdownMenu.Root>
  )
}
