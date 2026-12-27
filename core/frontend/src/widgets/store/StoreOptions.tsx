import { DropdownMenu, MenuContent, menuItemClass } from '@usecloud/ui/overlays'
import type { RefObject } from 'react'

import { Icon, PillButton } from '@/shared/ui'

export function StoreOptions({
  triggerRef,
  toggleSideload,
  openMigration,
  openGithub,
}: {
  triggerRef: RefObject<HTMLButtonElement | null>
  toggleSideload: () => void
  openMigration: () => void
  openGithub: () => void
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <PillButton ref={triggerRef} iconOnly tone="quiet" aria-label="Store options">
          <Icon name="moreHoriz" className="size-5" />
        </PillButton>
      </DropdownMenu.Trigger>
      <MenuContent align="end">
        <DropdownMenu.Item className={menuItemClass} onSelect={toggleSideload}>
          Install from .usecloud file
        </DropdownMenu.Item>
        <DropdownMenu.Item className={menuItemClass} onSelect={openMigration}>
          Review application inventory
        </DropdownMenu.Item>
        <DropdownMenu.Item className={menuItemClass} onSelect={openGithub}>
          Review GitHub repository or Compose
        </DropdownMenu.Item>
      </MenuContent>
    </DropdownMenu.Root>
  )
}
