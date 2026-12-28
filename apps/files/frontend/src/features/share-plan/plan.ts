// Never interpolate a Files path, server address or account into Samba syntax.
const special = /^(global|homes|printers|print|ipc|admin|con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

export function validFolder(path: string) {
  const bytes = new TextEncoder()
  return (
    !!path &&
    path.length <= 4096 &&
    bytes.encode(path).length <= 4096 &&
    !/[\\%\p{Cc}\p{Cf}\p{Cs}]/u.test(path) &&
    path
      .split('/')
      .every(
        (part) =>
          !!part &&
          part !== '.' &&
          part !== '..' &&
          !part.startsWith('.upload-') &&
          bytes.encode(part).length <= 255,
      )
  )
}
export function project(name: string) {
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(name) || special.test(name)) return null
  return {
    finder: 'smb://<server>/' + name,
    explorer: '\\\\<server>\\' + name,
    preview: [
      '[' + name + ']',
      'available = no',
      'read only = yes',
      'guest ok = no',
      'browseable = no',
      'follow symlinks = no',
      'wide links = no',
    ].join('\n'),
  }
}
export function suggest(path: string) {
  const leaf = path.split('/').at(-1) ?? ''
  return project(leaf) ? leaf : 'Documents'
}
