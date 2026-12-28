import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { external, pinned, verifyTools } from './versions.mjs'

mkdirSync(external, { recursive: true })
execFileSync(
  process.platform === 'win32' ? 'npm.cmd' : 'npm',
  [
    'install',
    '--prefix',
    external,
    '--ignore-scripts',
    '--no-fund',
    '--no-audit',
    '--save-exact',
    ...Object.entries(pinned).map(([name, value]) => name + '@' + value),
  ],
  { stdio: 'inherit', timeout: 240000 },
)
console.log(verifyTools())
