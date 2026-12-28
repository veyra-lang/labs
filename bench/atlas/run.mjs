// Calibrate independently in a new process for each timed input.
// Leave the previous reports in place if any driver or verification fails.
import { execFileSync as run } from 'node:child_process'
import { mkdtempSync, renameSync, rmdirSync } from 'node:fs'
import { resolve, basename } from 'node:path'
import { dir } from './baseline.mjs'
import { inputs } from './inputs.mjs'

const options = process.argv.slice(2)
if (options.some(v => v !== '--quick')) throw Error('Expected only the optional --quick flag')
const quick = options.includes('--quick')
const scratch = resolve(dir, '../../.tmp/atlas')
const folder = mkdtempSync(resolve(scratch, 'series-'))
const stage = basename(folder)
const command = { cwd: dir, stdio: 'inherit' }
console.log('Staging four reports in', stage)
for (const entry of inputs) {
  run(process.execPath, ['timed.mjs', entry.id, stage, ...options], command)
}
run(process.env.PYTHON || 'python3', ['-B', 'verify.py', '--stage', stage, ...options], command)
for (const entry of inputs) {
  const target = quick
    ? resolve(scratch, entry.file.replace('atlas', 'quick'))
    : resolve(dir, '../../results', entry.file)
  renameSync(resolve(folder, entry.file), target)
}
rmdirSync(folder)
console.log(
  quick ? 'Quick run verified. Public results are unchanged.' : 'Updated all four input reports.',
)
