import * as Primitive from '@radix-ui/react-switch'

export function Switch({
  label,
  checked,
  onCheckedChange,
  disabled,
}: {
  label: string
  checked: boolean
  disabled?: boolean
  onCheckedChange: (value: boolean) => void
}) {
  return (
    <Primitive.Root
      disabled={disabled}
      aria-label={label}
      checked={checked}
      onCheckedChange={onCheckedChange}
      className="uc-switch group flex h-11 w-13 shrink-0 items-center rounded-shape-pill border-2 border-outline bg-surface-container-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary"
    >
      <Primitive.Thumb className="uc-switch-thumb ms-[0.2rem] block size-[1.3rem] rounded-shape-pill bg-on-surface-variant transition-[margin-inline-start] duration-150 group-data-[state=checked]:ms-[1.45rem] group-data-[state=checked]:bg-on-primary motion-reduce:transition-none" />
    </Primitive.Root>
  )
}
