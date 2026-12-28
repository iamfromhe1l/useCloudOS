export function valid(path: string) {
  return (
    new TextEncoder().encode(path).length <= 4096 &&
    path
      .split('/')
      .every(
        (part) =>
          part &&
          part.trim() === part &&
          part !== '.' &&
          part !== '..' &&
          !part.startsWith('.upload-') &&
          !/[\\%\p{Cc}\p{Cf}]/u.test(part) &&
          new TextEncoder().encode(part).length <= 255,
      )
  )
}
