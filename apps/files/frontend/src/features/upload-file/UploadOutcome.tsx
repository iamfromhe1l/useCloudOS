export function UploadOutcome({ complete }: { complete: boolean }) {
  return (
    <p className="text-body-medium text-on-surface-variant">
      {complete
        ? 'Upload complete. Close to return to the folder.'
        : 'Some files were not confirmed uploaded. Check the destination to review retries. Close and check the folder manually if needed. Closing clears this selection.'}
    </p>
  )
}
