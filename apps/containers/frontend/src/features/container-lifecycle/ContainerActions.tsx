import {
  ContextMenu,
  ContextMenuContent,
  DropdownMenu,
  MenuContent,
  menuItemClass,
  menuSeparatorClass,
} from '@usecloud/ui/overlays'
import {
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useNavigate } from 'react-router-dom'

import type { ContainerAction } from '@/entities/container'
import { Icon, PillButton, Spinner } from '@/shared/ui'

import { useContainerAction } from './useContainerAction'
interface Props {
  id: string
  name: string
  state: string
  children?: (controls: ReactNode) => ReactElement
  navigationState?: unknown
}
export function ContainerActions({ id, name, state, children, navigationState }: Props) {
  const mutation = useContainerAction(id)
  const navigate = useNavigate()
  const running = state === 'running'
  const primary = running ? 'stop' : 'start'
  const [confirm, setConfirm] = useState<ContainerAction | null>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const group = useRef<HTMLDivElement>(null)
  const primaryButton = useRef<HTMLButtonElement>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  const initiator = useRef<HTMLButtonElement | null>(null)
  // An action takes focus itself. Let the menu restore focus only for ordinary dismissal.
  const menuAction = useRef(false)
  function restoreMenuFocus(event: Event) {
    if (!menuAction.current) return
    menuAction.current = false
    event.preventDefault()
    const target = cancel.current ?? group.current
    target?.focus()
  }
  function submit(action: ContainerAction) {
    group.current?.focus()
    setConfirm(null)
    mutation.mutate(action)
  }
  const run = (action: ContainerAction, trigger = moreButton.current) => {
    menuAction.current = trigger === moreButton.current
    initiator.current = trigger
    if (action === 'start') submit(action)
    else setConfirm(action)
  }
  useEffect(() => {
    if (!confirm) return
    const frame = requestAnimationFrame(() => cancel.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [confirm])
  function cancelOnEscape(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      dismiss()
    }
  }
  function dismiss() {
    setConfirm(null)
    initiator.current?.focus()
  }
  const result = mutation.latest
  const view = (segment = '') =>
    navigate(
      '/containers/' + encodeURIComponent(id) + segment,
      navigationState === undefined ? undefined : { state: navigationState },
    )
  const items = (context: boolean) => {
    const Menu = context ? ContextMenu : DropdownMenu
    return (
      <>
        <Menu.Label className="max-w-64 truncate px-3 py-2 text-label-medium text-on-surface-variant">
          {name}
        </Menu.Label>
        <Menu.Item className={menuItemClass} onSelect={() => view()}>
          Open details
        </Menu.Item>
        <Menu.Item className={menuItemClass} onSelect={() => view('?tab=logs')}>
          Logs
        </Menu.Item>
        <Menu.Separator className={menuSeparatorClass} />
        <Menu.Item
          className={menuItemClass}
          disabled={mutation.pending}
          onSelect={() => run('restart')}
        >
          Restart
        </Menu.Item>
        <Menu.Item
          className={menuItemClass + (running ? ' text-error' : '')}
          disabled={mutation.pending}
          onSelect={() => run(primary)}
        >
          {running ? 'Stop' : 'Start'}
        </Menu.Item>
      </>
    )
  }
  const controls = (
    <div className="max-w-full space-y-1 [overflow-wrap:anywhere]">
      <div
        ref={group}
        tabIndex={-1}
        className="flex gap-2"
        role="group"
        aria-label={'Actions for ' + name}
      >
        <PillButton
          ref={primaryButton}
          tone={running ? 'quiet' : 'primary'}
          aria-label={(running ? 'Stop ' : 'Start ') + name}
          disabled={mutation.pending}
          aria-busy={mutation.pending}
          onClick={() => run(primary, primaryButton.current)}
          icon={
            mutation.pending ? (
              <Spinner />
            ) : (
              <Icon name={running ? 'stop' : 'playArrow'} className="size-4" />
            )
          }
        >
          {mutation.pending ? 'Applying…' : running ? 'Stop' : 'Start'}
        </PillButton>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <PillButton
              ref={moreButton}
              iconOnly
              tone="quiet"
              disabled={mutation.pending}
              aria-label={'More actions for ' + name}
            >
              <Icon name="moreHoriz" className="size-5" />
            </PillButton>
          </DropdownMenu.Trigger>
          <MenuContent align="end" onCloseAutoFocus={restoreMenuFocus}>
            {items(false)}
          </MenuContent>
        </DropdownMenu.Root>
      </div>
      {confirm && (
        <div
          role="group"
          aria-label={'Confirm ' + confirm}
          className="max-w-80 space-y-2 rounded-shape-panel bg-surface-container-high p-3 text-body-small"
        >
          <p className="flex items-center gap-2 text-title-medium font-semibold">
            <Icon
              name={confirm === 'stop' ? 'stop' : 'restartAlt'}
              className="size-6 shrink-0 text-error"
            />
            {confirm === 'stop' ? 'Stop' : 'Restart'} {name}?
          </p>
          <p>
            {confirm === 'stop'
              ? 'This service will be unavailable until started again.'
              : 'People using this service may be disconnected.'}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <PillButton ref={cancel} onKeyDown={cancelOnEscape} tone="quiet" onClick={dismiss}>
              Cancel
            </PillButton>
            <PillButton
              tone="danger"
              onKeyDown={cancelOnEscape}
              disabled={mutation.pending}
              onClick={() => submit(confirm)}
            >
              Confirm {confirm}
            </PillButton>
          </div>
        </div>
      )}
      {!confirm && result?.status === 'success' && (
        <p role="status" className="flex items-center gap-2 text-body-small">
          <Icon name="info" className="size-5 shrink-0" />
          Last request accepted: {String(result.variables)}.
        </p>
      )}
      {!confirm && result?.status === 'error' && (
        <p role="alert" className="text-body-small text-error">
          {result.error?.message ?? 'Request failed.'}
        </p>
      )}
    </div>
  )
  if (!children) return controls
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div>{children(controls)}</div>
      </ContextMenu.Trigger>
      <ContextMenuContent onCloseAutoFocus={restoreMenuFocus}>{items(true)}</ContextMenuContent>
    </ContextMenu.Root>
  )
}
