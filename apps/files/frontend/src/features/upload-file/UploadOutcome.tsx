export function UploadOutcome({ complete }: { complete: boolean }) {
  return (
    <p className="text-body-medium text-on-surface-variant">
      {complete
        ? 'Upload complete. Close to return to the folder.'
        : 'Some files were not confirmed uploaded. Close and check the folder, then choose only the missing files with Upload files to try again.'}
    </p>
  )
}
