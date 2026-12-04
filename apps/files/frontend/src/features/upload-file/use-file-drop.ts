import { type RefObject, useEffect, useEffectEvent, useState } from 'react'

import { isFileDrag, readDroppedFiles } from './file-drop'

export function useFileDrop(
  target: RefObject<HTMLDivElement | null> | undefined,
  blocked: boolean,
  modalOpen: boolean,
  onFiles: (files: File[]) => void,
  onError: (message: string) => void,
) {
  const [hovering, setHovering] = useState(false)
  const canDrop = useEffectEvent(() => !blocked && !modalOpen)
  const accept = useEffectEvent((transfer: DataTransfer) => {
    if (blocked || modalOpen) return
    const result = readDroppedFiles(transfer)
    if (result.error) onError(result.error)
    else if (result.files.length) onFiles(result.files)
  })

  useEffect(() => {
    const element = target?.current
    if (!element) return
    let depth = 0

    function reset() {
      depth = 0
      setHovering(false)
    }

    function enter(event: DragEvent) {
      if (!isFileDrag(event.dataTransfer)) return
      event.preventDefault()
      depth++
      setHovering(canDrop())
    }

    function over(event: DragEvent) {
      if (!isFileDrag(event.dataTransfer) || !event.dataTransfer) return
      event.preventDefault()
      const allowed = canDrop()
      event.dataTransfer.dropEffect = allowed ? 'copy' : 'none'
      if (allowed && depth === 0) depth = 1
      setHovering(allowed)
    }

    function leave(event: DragEvent) {
      if (!depth || !isFileDrag(event.dataTransfer)) return
      if (event.relatedTarget instanceof Node && !element?.contains(event.relatedTarget)) {
        reset()
      } else {
        depth--
        if (depth === 0) setHovering(false)
      }
    }

    function drop(event: DragEvent) {
      if (!isFileDrag(event.dataTransfer) || !event.dataTransfer) return
      event.preventDefault()
      reset()
      accept(event.dataTransfer)
    }

    element.addEventListener('dragenter', enter)
    element.addEventListener('dragover', over)
    element.addEventListener('dragleave', leave)
    element.addEventListener('drop', drop)
    element.addEventListener('dragend', reset)
    window.addEventListener('blur', reset)
    return () => {
      element.removeEventListener('dragenter', enter)
      element.removeEventListener('dragover', over)
      element.removeEventListener('dragleave', leave)
      element.removeEventListener('drop', drop)
      element.removeEventListener('dragend', reset)
      window.removeEventListener('blur', reset)
    }
  }, [target])

  useEffect(() => {
    if (!modalOpen) return
    function suppressFileDrop(event: DragEvent) {
      if (!event.dataTransfer || !isFileDrag(event.dataTransfer)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'none'
      event.stopPropagation()
    }
    // The upload dialog is portalled outside the folder drop target.
    window.addEventListener('dragover', suppressFileDrop, true)
    window.addEventListener('drop', suppressFileDrop, true)
    return () => {
      window.removeEventListener('dragover', suppressFileDrop, true)
      window.removeEventListener('drop', suppressFileDrop, true)
    }
  }, [modalOpen])

  return hovering && !blocked && !modalOpen
}
