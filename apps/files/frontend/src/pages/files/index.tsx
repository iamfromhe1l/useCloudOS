import { usePermission } from '@usecloud/app-sdk/react'
import { PillButton } from '@usecloud/ui'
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
  const [area, setArea] = useState<(typeof areas)[number]['value']>(storage ? 'storage' : 'mine')
  // Keep current Shared storage UI exactly as before when family is not offered.
  if (!family) return <FileBrowser portal={portal} />
  const current = area === 'storage' && !storage ? 'mine' : area
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-surface-container-low">
      <header className="shrink-0 border-b border-outline-variant px-3 py-2">
        <div role="group" aria-label="File area" className="flex min-w-0 flex-wrap gap-2">
          {(storage ? areas : areas.slice(1)).map((item) => (
            <PillButton
              key={item.value}
              type="button"
              tone={current === item.value ? 'primary' : 'quiet'}
              aria-pressed={current === item.value}
              className="focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-primary focus-visible:outline-solid"
              onClick={() => setArea(item.value)}
            >
              {item.label}
            </PillButton>
          ))}
        </div>
      </header>
      <div className="min-h-0 flex-1">
        {current === 'storage' ? (
          <FileBrowser portal={portal} />
        ) : (
          <div className="h-full min-h-0 overflow-y-auto">
            <ConnectedFamilySpace key={current} section={current} />
          </div>
        )}
      </div>
    </div>
  )
}
