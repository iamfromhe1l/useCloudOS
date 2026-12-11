import audio from '@material-symbols/svg-400/rounded/audio_file.svg'
import code from '@material-symbols/svg-400/rounded/code.svg'
import document from '@material-symbols/svg-400/rounded/description.svg'
import folder from '@material-symbols/svg-400/rounded/folder.svg'
import archive from '@material-symbols/svg-400/rounded/folder_zip.svg'
import image from '@material-symbols/svg-400/rounded/image.svg'
import movie from '@material-symbols/svg-400/rounded/movie.svg'
import pdf from '@material-symbols/svg-400/rounded/picture_as_pdf.svg'
import { cn } from '@usecloud/ui'

/** Decorative file-type identity; extension is not a validation or capability signal. */
function fileIdentity(name: string, directory: boolean) {
  const extension = name.split('.').pop()?.toLowerCase() ?? ''
  if (directory) return { source: folder, tone: 'primary' as const }
  if (extension === 'pdf') return { source: pdf, tone: 'secondary' as const }
  if (/^(png|jpe?g|webp|gif|avif|svg)$/.test(extension))
    return { source: image, tone: 'tertiary' as const }
  if (/^(mp4|mkv|webm|mov)$/.test(extension)) return { source: movie, tone: 'tertiary' as const }
  if (/^(mp3|flac|wav|ogg|m4a)$/.test(extension))
    return { source: audio, tone: 'tertiary' as const }
  if (/^(zip|gz|tar|7z|rar)$/.test(extension))
    return { source: archive, tone: 'secondary' as const }
  if (/^(go|tsx?|jsx?|json|yaml|css|html|sh|py|rs)$/.test(extension))
    return { source: code, tone: 'neutral' as const }
  return { source: document, tone: 'neutral' as const }
}

const tones = {
  primary: 'bg-primary-container text-on-primary-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
  neutral: 'bg-surface-container-highest text-on-surface',
}
const sizes = { list: 'size-10', grid: 'size-12', details: 'size-14' }

export function FileIcon({
  name,
  directory,
  size = 'list',
  className,
}: {
  name: string
  directory: boolean
  size?: keyof typeof sizes
  className?: string
}) {
  const { source, tone } = fileIdentity(name, directory)
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center rounded-shape-medium',
        sizes[size],
        tones[tone],
        className,
      )}
      data-file-tone={tone}
    >
      <span
        className="size-6 shrink-0 bg-current"
        style={{ maskImage: `url("${source}")`, maskSize: 'contain', maskRepeat: 'no-repeat' }}
      />
    </span>
  )
}
