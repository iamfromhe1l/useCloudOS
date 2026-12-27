import { Icon, PillButton } from '@usecloud/ui'
import {
  DropdownMenu as Menu,
  MenuContent,
  menuItemClass,
  menuSeparatorClass,
} from '@usecloud/ui/overlays'

export function FileViewMenu({
  pinInbox,
  layout,
  setLayout,
  sort,
  setSort,
  hidden,
  setHidden,
}: {
  pinInbox?: () => void
  layout: 'list' | 'grid'
  setLayout: (value: 'list' | 'grid') => void
  sort: string
  setSort: (value: string) => void
  hidden: boolean
  setHidden: (value: boolean) => void
}) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <PillButton tone="neutral" shape="pill" icon={<Icon name="tune" className="size-5" />}>
          View
        </PillButton>
      </Menu.Trigger>
      <MenuContent align="end">
        <Menu.Label className="px-3 py-2 text-label-medium text-on-surface-variant">
          Layout
        </Menu.Label>
        <Menu.RadioGroup
          aria-label="Layout"
          value={layout}
          onValueChange={(value) => {
            if (value === 'list' || value === 'grid') setLayout(value)
          }}
        >
          {(['list', 'grid'] as const).map((value) => (
            <Menu.RadioItem key={value} value={value} className={menuItemClass}>
              <span className="size-4">
                {layout === value && <Icon name="checkCircle" className="size-4" />}
              </span>
              {value === 'list' ? 'List' : 'Grid'}
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
        <Menu.Separator className={menuSeparatorClass} />
        <Menu.Label className="px-3 py-2 text-label-medium text-on-surface-variant">
          Sort by
        </Menu.Label>
        <Menu.RadioGroup value={sort} onValueChange={setSort}>
          {[
            ['name', 'Name'],
            ['modified', 'Modified'],
            ['size', 'Size'],
            ['type', 'Type'],
          ].map(([value, label]) => (
            <Menu.RadioItem key={value} value={value!} className={menuItemClass}>
              <span className="size-4">
                {sort === value && <Icon name="checkCircle" className="size-4" />}
              </span>
              {label}
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
        <Menu.Separator className={menuSeparatorClass} />
        <Menu.CheckboxItem checked={hidden} onCheckedChange={setHidden} className={menuItemClass}>
          <span className="size-4">{hidden && <Icon name="checkCircle" className="size-4" />}</span>
          Show hidden files
        </Menu.CheckboxItem>
        {pinInbox && (
          <>
            <Menu.Separator className={menuSeparatorClass} />
            <Menu.Item className={menuItemClass} onSelect={pinInbox}>
              Use this folder as session inbox
            </Menu.Item>
          </>
        )}
      </MenuContent>
    </Menu.Root>
  )
}
