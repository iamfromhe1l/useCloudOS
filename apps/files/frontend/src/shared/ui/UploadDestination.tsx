import { Icon } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'

export function UploadDestination({ path }: { path: string }) {
  return (
    <Dialog.Description className="flex min-w-0 items-start gap-2 text-body-small text-on-surface-variant">
      <Icon name="folder" className="size-5 shrink-0 text-primary" />
      <span className="min-w-0 wrap-anywhere whitespace-pre-wrap">
        Destination: Shared storage{path && ' / ' + path}
      </span>
    </Dialog.Description>
  )
}
