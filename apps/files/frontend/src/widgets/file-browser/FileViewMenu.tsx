import { Icon, PillButton } from '@usecloud/ui'
import {
  DropdownMenu as Menu,
  MenuContent,
  menuItemClass,
  menuSeparatorClass,
} from '@usecloud/ui/overlays'
import { useRef, useState } from 'react'

import { SharePlan, validFolder } from '@/features/share-plan'

export function FileViewMenu({
  planFolder,
  portal,
  pinInbox,
  layout,
  setLayout,
  sort,
  setSort,
  hidden,
  setHidden,
}: {
  planFolder?: string
  portal: HTMLElement
  pinInbox?: () => void
  layout: 'list' | 'grid'
  setLayout: (value: 'list' | 'grid') => void
  sort: string
  setSort: (value: string) => void
  hidden: boolean
  setHidden: (value: boolean) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [planning, setPlanning] = useState<string>()
  const opening = useRef(false)
  if (planning && planning !== planFolder) setPlanning(undefined)
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <PillButton
          ref={trigger}
          className="files-tool files-view"
          aria-label="View"
          title="View"
          tone="neutral"
          shape="pill"
          icon={<Icon name="tune" className="size-5" />}
        >
          <span className="files-tool-label">View</span>
        </PillButton>
      </Menu.Trigger>
      <MenuContent
        align="end"
        onCloseAutoFocus={(e) => {
          if (opening.current) {
            e.preventDefault()
            opening.current = false
          }
        }}
      >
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
        {planFolder && validFolder(planFolder) && (
          <Menu.Item
            className={menuItemClass}
            onSelect={() => {
              opening.current = true
              setPlanning(planFolder)
            }}
          >
            Plan network share…
          </Menu.Item>
        )}
      </MenuContent>
      {planning && planning === planFolder && (
        <SharePlan
          path={planning}
          portal={portal}
          close={() => setPlanning(undefined)}
          restore={() => trigger.current?.focus()}
        />
      )}
    </Menu.Root>
  )
}
