function emptyFolder(path: string) {
  const tar = Buffer.alloc(1536)
  tar.write(path + '/')
  for (const [offset, size] of [
    [100, 8],
    [108, 8],
    [116, 8],
    [124, 12],
    [136, 12],
  ] as const)
    tar.write('0'.repeat(size - 1), offset)
  tar.fill(32, 148, 156)
  tar.write('5', 156)
  tar.write('ustar', 257)
  tar.write('00', 263)
  tar.write(
    tar
      .reduce((a, b) => a + b, 0)
      .toString(8)
      .padStart(6, '0') + '\0 ',
    148,
  )
  return tar
}
export function emptyTar(path: string) {
  return {
    body: emptyFolder(path),
    headers: {
      'Content-Type': 'application/x-tar',
      'Content-Disposition': 'attachment; filename=snapshot-folder.tar',
      'Content-Length': '1536',
    },
  }
}
