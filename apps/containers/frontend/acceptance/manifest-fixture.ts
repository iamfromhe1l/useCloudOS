import { readFile } from 'node:fs/promises'

import { parse } from 'yaml'

export const manifest = parse(
  await readFile(new URL('../../manifest/manifest.yaml', import.meta.url), 'utf8'),
)
