import { Icon } from '@usecloud/ui'

export function FileDropOverlay() {
  return (
    <div
      role="status"
      className="pointer-events-none absolute inset-2 z-50 grid place-items-center rounded-shape-large border-2 border-dashed border-primary bg-surface-container-high/95 p-4 text-center text-on-surface"
    >
      <div className="space-y-2">
        <Icon name="upload" className="mx-auto size-8 text-primary" />
        <p className="text-title-large">Drop files to upload</p>
        <p className="text-body-medium text-on-surface-variant">
          Up to 20 files in this folder. Existing files are not replaced.
        </p>
      </div>
    </div>
  )
}
