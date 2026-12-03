import { createUseCloudClient } from '@usecloud/app-sdk'

import { contentURL } from './content-url'
import { UploadRequestError } from './upload-request-error'

export { contentURL } from './content-url'
export { type PreviewImageFormat, previewImageFormat, readImagePreview } from './image-preview'
export { canPreviewText, readTextPreview, TextPreviewError } from './text-preview'
export const api = createUseCloudClient('files')
export function uploadFile(path: string, file: File, progress: (value: number) => void) {
  const xhr = new XMLHttpRequest()
  const promise = new Promise<void>((resolve, reject) => {
    xhr.open('PUT', contentURL(path))
    xhr.withCredentials = true
    let updated = 0
    xhr.upload.onprogress = (event) => {
      const now = Date.now()
      if (event.lengthComputable && (now - updated > 200 || event.loaded === event.total)) {
        updated = now
        progress(Math.round((event.loaded / event.total) * 100))
      }
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else {
        let message = 'Upload failed'
        try {
          const detail: unknown = JSON.parse(xhr.responseText).error.message
          if (typeof detail === 'string') message = detail.slice(0, 200)
        } catch {
          /* safe fallback */
        }
        reject(new UploadRequestError(message, xhr.status))
      }
    }
    xhr.onerror = () => reject(new Error('Upload connection failed'))
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'))
    xhr.send(file)
  })
  return { promise, cancel: () => xhr.abort() }
}
