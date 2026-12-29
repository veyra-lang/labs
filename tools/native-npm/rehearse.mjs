// Make a real patch-version build inside a new, private fixture. No remotes,
// publish command or changes to the caller's checkout or version files.
import assert from 'node:assert/strict'
import { execFileSync as execute } from 'node:child_process'
import {
  copyFileSync as copy,
  mkdirSync,
  readFileSync as read,
  readdirSync,
  writeFileSync as write,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { root, sourceLock, save, version } from './kit.mjs'

const args = process.argv.slice(2)
assert.equal(
  args.length,
  3,
  'Usage: node tools/native-npm/rehearse.mjs CORE_GIT NEW_FIXTURE ZIG_EXECUTABLE',
)
const [repo, stage, zig] = args.map(a => resolve(a))
const lock = sourceLock()
const parts = version.split('.')
const next = parts.slice(0, 2).join('.') + '.' + (Number(parts[2]) + 1)
assert.ok(Number.isSafeInteger(Number(parts[2]) + 1))
const tools = join(stage, 'tools/native-npm')
const core = join(stage, 'core')
const home = join(stage, 'home')
mkdirSync(stage)
mkdirSync(core)
mkdirSync(home)
mkdirSync(tools, { recursive: true })
const isolated = {
  HOME: home,
  TMPDIR: home,
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
}
function run(file, argv, cwd = stage) {
  execute(file, argv, { cwd, env: isolated, stdio: 'inherit' })
}
function change(path) {
  const old = read(path, 'utf8')
  const updated = old.replaceAll(version, next)
  assert.notEqual(old, updated, 'No version stamp in ' + path)
  write(path, updated)
}
run('python3', [join(root, 'tools/language.py'), '--from', repo])
run('git', [
  '-C',
  repo,
  'archive',
  '--format=tar',
  '--output=' + join(stage, 'input.tar'),
  lock.revision,
])
run('tar', ['-xf', join(stage, 'input.tar')], core)
for (const name of ['compiler/host/abi.h', 'compiler/engine/manifest.vey']) change(join(core, name))
run('git', ['init', '-q', '-b', 'private-rehearsal'], core)
run('git', ['add', '--all'], core)
run(
  'git',
  [
    '-c',
    'user.name=Local rehearsal',
    '-c',
    'user.email=fixture@example.invalid',
    '-c',
    'commit.gpgsign=false',
    '-c',
    'core.hooksPath=/dev/null',
    'commit',
    '-q',
    '-m',
    'Local patch rehearsal ' + next,
  ],
  core,
)

for (const name of Object.keys(lock.files)) {
  const path = join(stage, name.startsWith('library/') ? 'src/standard/' + name.slice(8) : name)
  mkdirSync(dirname(path), { recursive: true })
  copy(join(core, name), path)
}
copy(join(root, 'src/index.mjs'), join(stage, 'src/index.mjs'))
change(join(stage, 'src/index.mjs'))
copy(join(root, 'tools/language.py'), join(stage, 'tools/language.py'))
for (const name of readdirSync(join(root, 'tools/native-npm'))) {
  if (/\.(?:mjs|cjs|sh)$/.test(name)) copy(join(root, 'tools/native-npm', name), join(tools, name))
}
save(join(stage, 'package.json'), {
  name: 'native-release-fixture',
  private: true,
  type: 'module',
  version: next,
  nativeRehearsal: true,
})
run('make', ['-j', '3', 'verify'], core)
copy(join(core, 'build/veyra.wasm'), join(stage, 'compiler/veyrac.wasm'))
run('python3', ['tools/language.py', '--from', core, '--pin'])
run('sh', ['tools/native-npm/build.sh', core, 'build', zig])
run(process.execPath, ['tools/native-npm/pack.mjs', 'build/out', 'packages'])
run(process.execPath, ['tools/native-npm/verify.mjs', 'build/out', 'packages'])
console.log('Private rehearsal ready for', version, 'to', next)
