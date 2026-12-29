import { cva, type VariantProps } from 'class-variance-authority'
import type { ButtonHTMLAttributes, PropsWithChildren, ReactNode, Ref } from 'react'

import { cn } from './lib/cn'

const variants = cva(
  'pill-button inline-flex min-h-[var(--control-min-size,2.75rem)] min-w-0 max-w-full cursor-pointer items-center justify-center gap-2 px-[clamp(0.5rem,3vw,1rem)] py-2 text-center text-label-large font-semibold [overflow-wrap:anywhere] transition-[opacity,transform,background-color,color] duration-motion-short active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transform-none motion-reduce:transition-none motion-reduce:active:scale-100',
  {
    variants: {
      tone: {
        tonal: 'uc-tonal',
        outlined: 'uc-outlined',
        elevated: 'uc-elevated',
        primary:
          'border border-primary bg-primary text-on-primary hover:bg-primary-container hover:text-on-primary-container',
        neutral:
          'border border-transparent bg-surface-container-high text-on-surface hover:bg-surface-container-highest',
        danger:
          'border border-transparent bg-error-container text-on-error-container hover:border-error',
        quiet:
          'uc-quiet border border-transparent bg-transparent text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
      },
      shape: { control: 'rounded-shape-control', pill: 'rounded-shape-pill' },
      iconOnly: {
        true: 'uc-icon-action size-[var(--control-min-size,2.75rem)] shrink-0 p-0',
        false: '',
      },
    },
    defaultVariants: { tone: 'neutral', shape: 'control', iconOnly: false },
  },
)

/** Same visual geometry for native buttons and links representing the same action. */
export function buttonClassName({
  tone,
  iconOnly,
  shape,
  className,
}: VariantProps<typeof variants> & { className?: string } = {}) {
  return cn(
    variants({
      tone,
      iconOnly,
      shape: shape ?? (iconOnly || tone === 'primary' ? 'pill' : 'control'),
    }),
    'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-focus-ring',
    className,
  )
}

interface PillButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof variants> {
  icon?: ReactNode
  ref?: Ref<HTMLButtonElement>
}

export function PillButton({
  children,
  className,
  tone,
  iconOnly,
  shape,
  icon,
  ...props
}: PropsWithChildren<PillButtonProps>) {
  return (
    <button className={buttonClassName({ tone, iconOnly, shape, className })} {...props}>
      {icon}
      {children}
    </button>
  )
}
