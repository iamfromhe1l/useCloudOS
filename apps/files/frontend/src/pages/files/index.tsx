import { usePermission } from '@usecloud/app-sdk/react'
import { SegmentedControl } from '@usecloud/ui/selection'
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
        <SegmentedControl
          label="File area"
          options={storage ? areas : areas.slice(1)}
          value={current}
          onChange={setArea}
        />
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
