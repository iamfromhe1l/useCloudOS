export function UploadOutcome({ complete }: { complete: boolean }) {
  return (
    <p className="text-body-small text-on-surface-variant">
      {complete
        ? 'Upload complete. Close to return to the folder.'
        : 'Close and check the folder before a new upload.'}
    </p>
  )
}
