export interface Filesystem {
  mount_point: string
  mount_mode?: 'read-only' | 'read-write' | 'unknown'
  root_mount_relation?: 'same' | 'different' | 'unknown'
  filesystem: string
  total_bytes: number
  used_bytes: number
  available_bytes: number
  usage_percent: number
}

export interface FilesystemsResponse {
  filesystems: Filesystem[]
}
