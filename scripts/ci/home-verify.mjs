import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { projects, verify, hash } from './home-evidence.mjs'

const [directory, digest, head, base, checkout, run, attempt, viewport, ...controls] =
  process.argv.slice(2)
assert(
  Object.hasOwn(projects, viewport) && controls.length > 0,
  'provide viewport and unchanged controls',
)
for (const sha of [head, base, checkout]) assert.match(sha, /^[a-f0-9]{40}$/)
const git = (...args) => execFileSync('git', args, { maxBuffer: 6 * 1024 * 1024 })
assert.equal(git('rev-parse', 'HEAD').toString().trim(), checkout)
assert.equal(
  git('show', '-s', '--format=%P', checkout).toString().trim(),
  base + ' ' + head,
  'wrong merge parents',
)
const checks = verify(
  directory,
  digest,
  { head, base, checkout, run, attempt, viewport },
  resolve('core/frontend/tests/__screenshots__', viewport),
)
const { renderer } = JSON.parse(readFileSync(resolve(directory, 'manifest.json')))
assert(renderer.chromiumVersion && renderer.chromiumVersion === renderer.lockedChromium)
assert(renderer.os.includes('ID=ubuntu') && renderer.os.includes('VERSION_ID="24.04"'))
assert.equal(renderer.packageLock, hash(readFileSync('package-lock.json')))
assert.equal(renderer.config, hash(readFileSync('core/frontend/playwright.config.ts')))
for (const name of new Set(controls)) {
  const control = checks.find((item) => item.name === name)
  assert(control?.firstTest === 'passed', 'unconfirmed first-attempt control: ' + name)
  assert.equal(
    control.expected,
    hash(
      git('show', base + ':core/frontend/tests/__screenshots__/' + viewport + '/' + name + '.png'),
    ),
    'control changed relative to base',
  )
}
for (const item of checks) {
  if (item.firstTest !== 'passed')
    assert(
      item.firstTest === 'failed' && item.assertion === 'failed' && item.completeTriple,
      'incomplete evidence: ' + item.name,
    )
}
console.log('Evidence inventory and named controls verified. Review all differences independently.')
