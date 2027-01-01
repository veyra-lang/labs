// One local entry point for contributors. Publication always has a
// separate explicit command and is never part of a verification run.
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { platform } from 'node:os'
import process from 'node:process'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const [suite = 'local', ...extras] = process.argv.slice(2)
if (!['local', 'release', 'browser', '--help'].includes(suite) || extras.length)
  throw Error('Use npm run verify [-- browser|release]')
if (suite === '--help') {
  console.log('local     Language snapshot, package boundaries, tests, manuals, build and links')
  console.log('browser   Built site, desktop and touch checks in Chromium and WebKit')
  console.log(
    'release   Both suites, installation, upgrades, benchmark verification and native checks',
  )
  process.exit(0)
}
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const python = process.platform === 'win32' ? 'python' : 'python3'
const report = { suite, passed: false, checks: [] }
mkdirSync('.tmp', { recursive: true })
const receipt = '.tmp/verify-' + suite + '.json'
const save = () => writeFileSync(receipt, JSON.stringify(report, null, 2) + '\n')
function run(bin, ...args) {
  const line = [bin === process.execPath ? 'node' : bin, ...args].join(' ')
  console.log('\n[' + (report.checks.length + 1) + '] ' + line)
  const started = performance.now()
  const entry = { command: line, ok: false }
  report.checks.push(entry)
  save()
  const child = spawnSync(bin, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32' && bin === npm,
  })
  entry.ms = Math.round(performance.now() - started)
  entry.ok = child.status === 0
  save()
  if (child.error) throw child.error
  if (!entry.ok) throw Error('Failed ' + line)
}
const task = name => run(npm, 'run', name)
const node = (...args) => run(process.execPath, ...args)
async function browsers() {
  if (!existsSync('docs/index.html')) throw Error('Run npm run build first.')
  const host = spawn(process.execPath, ['tools/serve.mjs', '0'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    const log = createInterface({ input: host.stdout })
    const [url] = await once(log, 'line', { signal: AbortSignal.timeout(10000) })
    if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url)) throw Error('Expected the local test server')
    const jobs = [
      ['site-test', '--all', '--axe'],
      ['site-test', '--all', '--webkit'],
      ['gallery-test', '--both', '--audit'],
      ['gallery-test', '--both', '--audit', '--webkit'],
      ['guide-demos-test', '--all'],
      ['lab-build-test'],
      ['install-test'],
      ['cookbook-test'],
      ['cookbook-test', '--webkit'],
      ['outcomes-test'],
      ['pools-test'],
      ['position-test'],
      ['atlas-inputs-test'],
      ['mill-test', '--short'],
      ['ten-test'],
      ['ten-test', '--webkit'],
      ['ideas-test'],
      ['ideas-test', '--webkit'],
      ['ts-playground-test'],
    ]
    for (const [name, ...args] of jobs) node('tools/' + name + '.mjs', url, ...args)
    for (const flag of ['--chromium', '--webkit', '--firefox'])
      node('tools/ledger-test.mjs', url + 'ledger/', flag)
    node('tools/agent-context-test.mjs', '--short')
    node('tools/powder-test.mjs')
    node('tools/arcade-browser.mjs')
    node('tools/projects-test.mjs', '--browser')
    node('tools/projects-test.mjs', '--browser', '--webkit')
  } finally {
    host.kill()
  }
}
save()
if (suite !== 'browser') {
  run(python, '-B', 'tools/check-docs.py')
  task('check:language')
  run(python, '-B', 'tools/engine.py')
  task('check:layout')
  task('format:check')
  task('check:types')
  task('check:typescript')
  node('bench/prompts/report.mjs', '--replay')
  node('bench/exam/replay.mjs', '--current')
  node('bench/exam/tables.mjs')
  node('bench/heldout/verify.mjs')
  node('bench/independent/verify.mjs')
  node('bench/independent/readout.mjs')
  node('tools/render-program.mjs', '--check')
  for (const tool of ['nav-source', 'physics3-source', 'character-source', 'lighting-kernel'])
    node('tools/' + tool + '.mjs', '--check')
  node('tools/gamepad-source.mjs', '--check')
  node('tools/arena-map/art.mjs', '--check')
  node('tools/arena-map/pack.mjs', 'dusk', '--check')
  run(npm, 'test')
  task('build')
  task('test:links')
}
if (suite === 'release') {
  task('test:packages')
  run(python, 'tools/npm/inspect.py')
  node('tools/npm/clean-test.mjs', '--cached', '--sources')
  node('bench/playtest/report.mjs', '--replay')
  node('tools/upgrade-test.mjs', '--cached')
  task('test:distribution')
  task('test:atlas')
  run(python, '-B', 'bench/workshop/verify.py')
  run(python, '-B', 'bench/memory-lab/verify.py', '--compiler', 'compiler/veyrac.wasm')
  run(python, '-B', 'bench/skyloam/verify.py', '--page')
  run(python, '-B', 'bench/skyloam/order.py', '--prepare')
  node('bench/skyloam/compare.mjs')
  run(python, '-B', 'bench/audit/test_atlas.py')
  run(python, '-B', 'bench/audit/verify_record.py')
  node('bench/audit/atlas_coverage.mjs', '--check')
  run(python, '-B', 'bench/audit/rejected_series.py')
  run(python, '-B', 'bench/audit/comparisons.py')
  run(python, '-B', 'bench/audit/verify_history.py')
  run(python, '-B', 'bench/audit/compare_releases.py')
  node('bench/audit/compare-releases.mjs')
  run(python, '-B', 'bench/ledger/evaluate.py', '--check')
  run(python, '-B', 'bench/ledger/replication.py', '--check')
  node('tools/native-npm/release.mjs', 'verify')
  node('tools/performance-tables.mjs')
  node('bench/atlas/changes.mjs', '--check')
  node('bench/compile/verify.mjs')
  node('bench/builder/verify.mjs')
  node('bench/godot/verify.mjs')
  node('bench/compile/impact.mjs', '--check')
  node('--expose-gc', 'tools/stress.mjs', '--check')
  task('test:sanitizers')
  if (platform() === 'darwin') node('tools/native-memory.mjs', '--check')
}
if (suite !== 'local') await browsers()
report.passed = true
save()
console.log('Passed', report.checks.length, 'checks. Local record in', receipt)
