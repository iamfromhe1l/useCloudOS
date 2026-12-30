import type { CopyPoint } from './transfer'
export function TransferDetails({ point }: { point: CopyPoint }) {
  return (
    <details className="text-body-small text-on-surface-variant">
      <summary className="cursor-pointer py-3 font-medium">Snapshot and transfer details</summary>
      <p>Plan: {point.plan}</p>
      <p>Snapshot: {point.snapshot}</p>
      <p>
        {point.file
          ? 'Backup must verify the snapshot before sending this file through your browser to Files.'
          : 'Backup checks the saved SHA-256 before sending the file through this browser to Files.'}
      </p>
    </details>
  )
}
