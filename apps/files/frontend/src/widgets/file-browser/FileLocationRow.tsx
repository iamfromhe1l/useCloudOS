import type { ComponentProps } from 'react'

import { FileSearch } from './FileSearch'
import { FolderNavigation } from './FolderNavigation'

export function FileLocationRow({
  navigation,
  search,
}: {
  navigation: ComponentProps<typeof FolderNavigation>
  search: ComponentProps<typeof FileSearch>
}) {
  return (
    <div className="files-location-row">
      <FolderNavigation {...navigation} />
      <FileSearch {...search} />
    </div>
  )
}
