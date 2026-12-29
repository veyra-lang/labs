// Copy this file, evidence.json and the six target folders to a matching
// computer. No npm dependencies, compiler, Studio or display server needed.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync as read, writeFileSync as write, mkdirSync, lstatSync } from 'node:fs'
import { join, resolve, basename } from 'node:path'
import { parseArgs } from 'node:util'

const args = parseArgs({
  options: {
    root: { type: 'string' },
    out: { type: 'string' },
    runner: { type: 'string' },
    target: { type: 'string' },
    steam: { type: 'boolean' },
  },
}).values
assert.ok(args.root && args.out, 'Use --root PORTS_TEST_OUTPUT --out NEW_REPORT_DIRECTORY')
const source = resolve(args.root)
const report = resolve(args.out)
const platform = process.platform === 'darwin' ? 'macos' : process.platform + '-' + process.arch
const target = args.target ?? platform
assert.ok(['linux-x64', 'linux-arm64', 'win32-x64', 'win32-arm64', 'macos'].includes(target))
if (target !== platform && !args.runner)
  throw Error('Use a compatible host or provide --runner explicitly.')
const program =
  target === 'macos'
    ? 'Game.app/Contents/MacOS/Game'
    : target.startsWith('win32-')
      ? 'Game.exe'
      : 'Game'
const sha = path => createHash('sha256').update(read(path)).digest('hex')
const list = JSON.parse(read(join(source, 'evidence.json')))
const names = ['crossing', 'midnight', 'orchard', 'prism', 'sparks', 'tidepost']
assert.deepEqual(list.map(item => item.id).sort(), names)
mkdirSync(report)
const results = []
for (const item of list) {
  const { id, ticks } = item
  const path = args.steam
    ? join(source, id, 'steam/content', target, program)
    : join(source, id, target, program)
  if (args.steam) {
    const launch = JSON.parse(read(join(source, id, 'steam/launch-options.json')))
    const option = launch.options.find(row => row.target === target)
    assert.equal(option.localBinary, 'content/' + target + '/' + program)
    assert.equal(option.executable, target + '/' + (target === 'macos' ? 'Game.app' : program))
    assert.deepEqual(option.arguments, [])
    assert.deepEqual(option.replayCheck, ['--verify'])
  }
  assert.ok(lstatSync(path).isFile())
  const hash = sha(path)
  assert.equal(hash, item.binaries[target], 'Unexpected ' + target + ' executable for ' + id)
  function run(...params) {
    const command = args.runner ? [args.runner, path] : [path]
    const output = execFileSync(command[0], [...command.slice(1), ...params], {
      cwd: report,
      timeout: 120000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    return JSON.parse(output.trim())
  }
  if (target !== 'macos') assert.equal(run('--smoke').tick, 0)
  const final = run('--verify')
  if (target === 'macos') {
    assert.equal(final.state.tick, ticks)
    assert.equal(final.state.won, true)
  } else {
    assert.equal(final.tick, ticks)
    assert.equal(final.result, 1)
    assert.deepEqual(final.values, item.observation)
  }
  const image = id + '.png'
  const snapshot = run('--frame', '30', image)
  assert.equal(snapshot.state?.tick ?? snapshot.tick, 30)
  const png = join(report, image)
  const bytes = read(png)
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.ok(bytes.readUInt32BE(16) >= 100 && bytes.readUInt32BE(20) >= 100)
  results.push({ id, ticks, executableSHA256: hash, previewSHA256: sha(png) })
  console.log(target, id, ticks, 'recorded ticks and frame 30 verified')
}
write(
  join(report, 'execution.json'),
  JSON.stringify(
    {
      host: platform,
      target,
      runner: args.runner ? basename(args.runner) : null,
      depotCopy: !!args.steam,
      results,
    },
    null,
    2,
  ) + '\n',
)
