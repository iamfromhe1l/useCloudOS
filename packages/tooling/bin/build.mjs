#!/usr/bin/env node
import { spawnSync } from 'node:child_process'

import { cleanDistribution } from '../index.js'

await cleanDistribution(process.cwd())
const compiler = spawnSync('tsc', ['--project', 'tsconfig.json'], { stdio: 'inherit' })
if (compiler.error) throw compiler.error
process.exitCode = compiler.status ?? 1
