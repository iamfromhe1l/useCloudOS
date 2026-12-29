import * as AlertDialog from '@radix-ui/react-alert-dialog'
import * as ContextMenu from '@radix-ui/react-context-menu'
import * as Dialog from '@radix-ui/react-dialog'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import * as Popover from '@radix-ui/react-popover'
import type { ComponentProps, ReactNode } from 'react'

import { cn } from './lib/cn'
import styles from './MenuSurface.module.css'
import { usePortalContainer } from './PortalProvider'

export { AlertDialog, ContextMenu, Dialog, DropdownMenu, Popover }
export const menuItemClass =
  'uc-menu-item flex min-h-[var(--control-min-size,2.75rem)] min-w-0 cursor-pointer items-center gap-3 rounded-shape-panel-inner px-3 py-2 text-body-medium [overflow-wrap:anywhere] outline-none data-[highlighted]:bg-selection data-[highlighted]:text-on-selection data-[disabled]:pointer-events-none data-[disabled]:opacity-45'
export const menuSeparatorClass = 'my-1 h-px bg-outline-variant'
const surface =
  'uc-popup z-100 rounded-shape-panel border border-outline-variant bg-surface-container-high p-[calc(var(--shape-panel-gap,0.5rem)-1px)] text-on-surface shadow-[0_8px_32px_var(--uc-shadow)/18%]'
export function MenuContent({ className, ...props }: ComponentProps<typeof DropdownMenu.Content>) {
  const container = usePortalContainer()
  return (
    <DropdownMenu.Portal container={container}>
      <DropdownMenu.Content
        sideOffset={6}
        collisionPadding={12}
        className={cn(surface, styles.menu, className)}
        {...props}
      />
    </DropdownMenu.Portal>
  )
}
export function ContextMenuContent({
  className,
  ...props
}: ComponentProps<typeof ContextMenu.Content>) {
  const container = usePortalContainer()
  return (
    <ContextMenu.Portal container={container}>
      <ContextMenu.Content
        collisionPadding={12}
        className={cn(surface, styles.menu, className)}
        {...props}
      />
    </ContextMenu.Portal>
  )
}
export function PopoverContent({ className, ...props }: ComponentProps<typeof Popover.Content>) {
  const container = usePortalContainer()
  return (
    <Popover.Portal container={container}>
      <Popover.Content
        sideOffset={8}
        collisionPadding={12}
        className={cn(
          surface,
          'max-w-[calc(100vw-24px)] min-w-52 rounded-shape-overlay p-[calc(var(--space-2,0.5rem)-1px)]',
          className,
        )}
        {...props}
      />
    </Popover.Portal>
  )
}

/** Modal layout inside Dialog.Root. The caller owns the trigger, dismissal and form. */
export function DialogFrame({
  title,
  description,
  actions,
  children,
  className,
  ...props
}: Omit<ComponentProps<typeof Dialog.Content>, 'title' | 'asChild'> & {
  title: string
  description?: string
  actions?: ReactNode
}) {
  const container = usePortalContainer()
  return (
    <Dialog.Portal container={container}>
      <Dialog.Overlay className="uc-dialog-backdrop">
        <Dialog.Content
          {...(!description && { 'aria-describedby': undefined })}
          {...props}
          className={cn(
            'uc-dialog-frame min-w-0 rounded-shape-overlay bg-surface-container-high [overflow-wrap:anywhere] text-on-surface',
            className,
          )}
        >
          <Dialog.Title className="text-title-large font-semibold">{title}</Dialog.Title>
          {description && (
            <Dialog.Description className="text-body-medium text-on-surface-variant">
              {description}
            </Dialog.Description>
          )}
          {children}
          {actions && <div className="uc-dialog-actions">{actions}</div>}
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Portal>
  )
}
