import type { ComponentProps } from 'react'

import { Icon } from '@/shared/ui'
export function ControlCenterTrigger(props: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      aria-label="Open control center"
      aria-haspopup="dialog"
      className="grid size-[clamp(44px,var(--control-min-size),56px)] shrink-0 place-items-center rounded-shape-pill bg-secondary-container text-on-secondary-container"
      {...props}
    >
      <Icon name="tune" className="size-[min(1.25rem,24px)]" />
    </button>
  )
}
