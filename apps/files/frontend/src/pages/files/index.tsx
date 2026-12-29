import { usePermission } from '@usecloud/app-sdk/react'
import { ActionGroup, AppLayout, Button, Icon } from '@usecloud/ui'
import { useState } from 'react'

import { ConnectedFamilySpace } from '@/widgets/family-space'
import { FileBrowser } from '@/widgets/file-browser'

const areas = [
  { value: 'storage', label: 'Shared storage' },
  { value: 'mine', label: 'My files' },
  { value: 'shared', label: 'Shared with me' },
] as const

export function FilesPage({ portal }: { portal: HTMLElement }) {
  const family = usePermission('files.family')
  const storage = usePermission('storage.shared.read')
  const [familyPending, setFamilyPending] = useState(false)
  const [area, setArea] = useState<(typeof areas)[number]['value']>(storage ? 'storage' : 'mine')
  if (!family) return <FileBrowser portal={portal} />
  const current = area === 'storage' && !storage ? 'mine' : area
  if (current === 'storage')
    return (
      <FileBrowser
        portal={portal}
        areas={
          <ActionGroup aria-label="File area" className="files-areas">
            {areas.slice(1).map((item) => (
              <Button
                key={item.value}
                icon={
                  <Icon
                    name={item.value === 'mine' ? 'folder' : 'cloud'}
                    className="size-5 shrink-0"
                  />
                }
                tone="quiet"
                disabled={familyPending}
                onClick={() => setArea(item.value)}
              >
                {item.label}
              </Button>
            ))}
          </ActionGroup>
        }
      />
    )
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <header className="shrink-0 px-3 py-2">
        <ActionGroup aria-label="File area" className="min-w-0 flex-wrap">
          {(storage ? areas : areas.slice(1)).map((item) => (
            <Button
              shape="control"
              key={item.value}
              type="button"
              tone={current === item.value ? 'primary' : 'quiet'}
              aria-pressed={current === item.value}
              disabled={familyPending}
              className="uc-selectable min-w-0"
              onClick={() => {
                if (!familyPending) setArea(item.value)
              }}
            >
              {item.label}
            </Button>
          ))}
        </ActionGroup>
        {familyPending && (
          <p role="status" className="mt-2 text-body-small text-on-surface-variant">
            Finish the current family change before switching file areas.
          </p>
        )}
      </header>
      <div className="min-h-0 flex-1">
        <AppLayout bodyLabel={familyPending ? 'Family change progress' : 'Family content'}>
          <ConnectedFamilySpace
            key={current}
            section={current}
            onPendingChange={setFamilyPending}
          />
        </AppLayout>
      </div>
    </div>
  )
}
