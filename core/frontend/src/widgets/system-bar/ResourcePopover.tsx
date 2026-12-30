import { Popover, PopoverContent } from '@usecloud/ui/overlays'
import { type ReactNode, useEffect, useState } from 'react'

import { ResourceSample, useSystemResources } from '@/entities/system'
import { formatBytes, formatPercentage } from '@/shared/lib'
import { MetricWidget } from '@/shared/ui'

import styles from './SystemBar.module.css'
export function ResourcePopover({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(true), [])
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button className={styles.metrics} aria-label="System resources">
          {children}
        </button>
      </Popover.Trigger>
      <PopoverContent
        aria-label="System resources"
        align="end"
        className="@container max-h-[var(--radix-popover-content-available-height)] w-96 min-w-0 overflow-y-auto overscroll-contain"
      >
        <h2 className="mb-3 text-title-medium font-semibold">System resources</h2>
        {open && (
          <>
            <ResourceReadings />
            <div className="mt-3">
              <ResourceSample />
            </div>
          </>
        )}
      </PopoverContent>
    </Popover.Root>
  )
}

function ResourceReadings() {
  const query = useSystemResources()
  return query.isSuccess ? (
    <div className="grid gap-2 @min-[17rem]:grid-cols-2">
      <MetricWidget
        label="CPU"
        value={formatPercentage(query.data.cpu.usage_percent)}
        progress={query.data.cpu.usage_percent}
      />
      <MetricWidget
        tone="secondary"
        label="Memory"
        value={formatBytes(query.data.memory.used_bytes)}
        progress={query.data.memory.usage_percent}
      />
    </div>
  ) : (
    <p>{query.isPending ? 'Reading resources…' : 'Resources unavailable'}</p>
  )
}
