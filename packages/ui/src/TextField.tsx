import { type ComponentPropsWithRef, type ReactElement, useId } from 'react'

import { cn } from './lib/cn'

type Variant = 'filled' | 'outlined'

interface FieldProps {
  label: string
  hint?: string
  error?: string
  id?: string
  'aria-describedby'?: string
}

type Control = Pick<FieldProps, 'aria-describedby'> & { id: string; 'aria-invalid'?: true }

/** Bind a single native control. Supporting text remains outside its accessible name. */
export function Field({
  label,
  hint,
  error,
  id,
  'aria-describedby': describedBy,
  children,
}: FieldProps & { children: (control: Control) => ReactElement }) {
  const generated = useId()
  const controlId = id ?? generated
  const hintId = hint ? generated + '-hint' : undefined
  const errorId = error ? generated + '-error' : undefined
  const control = (
    <label
      htmlFor={controlId}
      className="block min-w-0 space-y-2 text-label-large [overflow-wrap:anywhere]"
    >
      <span>{label}</span>
      {children({
        id: controlId,
        'aria-describedby': [describedBy, errorId, hintId].filter(Boolean).join(' ') || undefined,
        ...(error && { 'aria-invalid': true as const }),
      })}
    </label>
  )
  return (
    <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
      {control}
      {error && (
        <p id={errorId} role="alert" className="text-body-small text-error">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-body-small text-on-surface-variant">
          {hint}
        </p>
      )}
    </div>
  )
}

const controlClass =
  'uc-field min-h-[var(--control-min-size,2.75rem)] w-full min-w-0 rounded-shape-control border border-outline bg-surface-container-lowest px-3.5 text-body-medium text-on-surface placeholder:text-on-surface-variant disabled:opacity-50'

export function TextField({
  label,
  hint,
  error,
  className,
  id,
  'aria-describedby': description,
  variant,
  ...props
}: ComponentPropsWithRef<'input'> & FieldProps & { variant?: Variant }) {
  return (
    <Field label={label} id={id} hint={hint} error={error} aria-describedby={description}>
      {(control) => (
        <input
          data-field={variant}
          placeholder={variant ? ' ' : undefined}
          {...props}
          {...control}
          className={cn(controlClass, className)}
        />
      )}
    </Field>
  )
}

export function SelectField({
  label,
  hint,
  error,
  className,
  id,
  'aria-describedby': description,
  children,
  variant = 'filled',
  ...props
}: ComponentPropsWithRef<'select'> & FieldProps & { variant?: Variant }) {
  return (
    <Field label={label} id={id} hint={hint} error={error} aria-describedby={description}>
      {(control) => (
        <select
          data-field={variant}
          {...props}
          {...control}
          className={cn(controlClass, className)}
        >
          {children}
        </select>
      )}
    </Field>
  )
}
