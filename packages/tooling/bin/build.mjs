#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

import { cleanDistribution } from '../index.js'

await cleanDistribution(process.cwd())
// Launch the compiler through node so the build works on every platform,
// including Windows where tsc is only available as a .cmd shim.
const require = createRequire(import.meta.url)
const compiler = spawnSync(
  process.execPath,
  [require.resolve('typescript/bin/tsc'), '--project', 'tsconfig.json'],
  { stdio: 'inherit' },
)
if (compiler.error) throw compiler.error
process.exitCode = compiler.status ?? 1
