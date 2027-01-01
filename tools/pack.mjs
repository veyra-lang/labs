import { execFileSync } from 'node:child_process'
import {
  readFileSync as read,
  writeFileSync as write,
  copyFileSync as copy,
  readdirSync as ls,
  mkdirSync as mkdir,
  lstatSync,
  chmodSync,
  mkdtempSync,
} from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { configs, manifest, release } from './npm/manifests.mjs'
import { compile } from '../src/index.mjs'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const cmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const readme = 'README.md',
  base = resolve('dist/npm')
mkdir(base, { recursive: true })
mkdir('.tmp', { recursive: true })
const staging = mkdtempSync(resolve('.tmp/pack-'))
const reports = [],
  archives = []
// The generated projects need these exact source templates. Keep platform
// scripts and native inputs confined to the Studio package.
const portResources = new Set([
  'ports/README.md',
  ...[
    'abi-demo.c',
    'abi-verify.c',
    'board-render.h',
    'display.h',
    'main.c',
    'png.h',
    'scene-render.h',
    'veyra_port.c',
    'veyra_port.h',
    'window-linux.h',
    'window-win.h',
  ].map(file => 'ports/runtime/' + file),
  ...[
    'GameActivity.java',
    'GameApp.m',
    'Native.pbxproj',
    'NativeGame.java',
    'NativeGameActivity.java',
    'NativeGameApp.m',
    'UnrealTest.cpp',
    'VeyraGame.Build.cs',
    'VeyraGameComponent.cpp',
    'VeyraGameComponent.h',
    'VeyraHost.h',
    'native-jni.c',
    'native-simulator.sh',
    'project.pbxproj',
    'simulator.sh',
    'unreal-check.sh',
  ].map(file => 'ports/templates/' + file),
])
function allowed(id, name) {
  return (
    /^[a-zA-Z0-9._/-]+$/.test(name) &&
    !name.split('/').some(k => k.startsWith('.')) &&
    (/\.(?:mjs|mts|vey|wasm)$/.test(name) ||
      /^compiler\/(?:object-cache\.h|driver\.c|win32\.c|README\.md|UNICODE-LICENSE\.txt|engine\/order|boot\/(?:prepare|seed|stage|compare)\.c|check\/unicode\.c|runtime\/(?:pool|traps)\.h|host\/[\w-]+\.h)$/.test(
        name,
      ) ||
      /^godot\/(?:binding\.c|(?:kernel|player|board|stage|assemble|verify|controls)\.gd|sea\.vshader|README\.md)$/.test(
        name,
      ) ||
      /^desktop\/(?:Makefile|board\.h|audio\.[hm]|metal\.[hm]|stage\.metal|drawing\.[hm]|player\.m|replay\.c|README\.md)$/.test(
        name,
      ) ||
      /^gen\/(?:rpc|meet|studio|player|games|flat|start|rollback)\.html\.gz$/.test(name) ||
      name === 'gen/game.icns' ||
      name === 'gen/studio.icns' ||
      (id === 'engine' && name === 'app/page.css') ||
      /^app\/(?:host\.m|game\.[mh])$/.test(name) ||
      (id === 'engine' &&
        /^cli\/templates\/(?:common\/(?:AGENTS\.md|README\.md|package\.json|gitignore)|[23]d\/game\.json)$/.test(
          name,
        )) ||
      (id === 'engine' &&
        /^(?:mesh|character|island|gamepad|nav|physics3)\/README\.md$/.test(name)) ||
      (id === 'studio' && portResources.has(name)) ||
      [readme, 'LICENSE', 'package.json', 'Makefile', 'build-windows.cmd'].includes(name))
  )
}
assert.deepEqual(
  configs.map(c => c.id).sort(),
  [...release.members].sort(),
  'All public packages need entries in release.json',
)
execFileSync(process.execPath, ['tools/standard.mjs', '--check'])
execFileSync(process.execPath, ['tools/agent-source.mjs', '--check'])
execFileSync(process.execPath, ['tools/game-icon.mjs', '--check'])
execFileSync(process.execPath, ['tools/mcp-templates.mjs', '--check'])
execFileSync(process.execPath, ['compiler/build.mjs', '--check-wasm'])
execFileSync(process.execPath, ['tools/builder-kernels.mjs', '--check'])
execFileSync(process.execPath, ['tools/fractal-compiler.mjs', '--check'])
execFileSync(process.execPath, ['tools/engine-kernels.mjs', '--check'])
execFileSync(process.execPath, ['tools/gamepad-source.mjs', '--check'])
execFileSync(process.execPath, ['tools/arena-template.mjs', '--check'])
execFileSync(process.execPath, ['tools/glass-template.mjs', '--check'])
execFileSync(process.execPath, ['tools/bridge-source.mjs', '--check'])
const ts = read('packages/typescript/compiler.vey', 'utf8')
assert.ok(
  Buffer.from(
    compile(ts, { file: 'packages/typescript/compiler.vey', fuel: 12000000 }).bytes,
  ).equals(read('packages/typescript/compiler.wasm')),
  'Run npm run build:bindings first',
)
for (const cfg of configs) {
  const dir = join(staging, cfg.id),
    src = resolve(cfg.source ?? 'packages/' + cfg.id),
    pkg = manifest(cfg)
  const expected = new Set(['package.json'])
  mkdir(dir)
  write(join(dir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
  function add(name) {
    if (name === 'examples/*.vey')
      return ls('examples')
        .filter(x => x.endsWith('.vey'))
        .forEach(f => add('examples/' + f))
    const path = name === 'LICENSE' ? resolve(name) : join(src, name)
    const generated = cfg.generate?.[name]
    if (!generated) {
      const stat = lstatSync(path)
      if (stat.isDirectory())
        return ls(path)
          .sort()
          .forEach(fn => add(name + '/' + fn))
      if (!stat.isFile()) throw Error('Nonregular input ' + name)
    }
    assert.ok(allowed(cfg.id, name), 'Unexpected path ' + name)
    const out = join(dir, name)
    mkdir(dirname(out), { recursive: true })
    if (generated) write(out, generated)
    else copy(path, out)
    if (Object.values(pkg.bin ?? {}).includes('./' + name)) chmodSync(out, 0o755)
    expected.add(name)
  }
  for (const name of pkg.files) add(name)
  if (cfg.id === 'studio')
    for (const name of portResources)
      assert.ok(expected.has(name), 'Missing platform template ' + name)
  const list = JSON.parse(
    execFileSync(
      cmd,
      ['pack', '--ignore-scripts', '--offline', '--pack-destination', base, '--json'],
      { encoding: 'utf8', cwd: dir },
    ),
  )[0]
  assert.equal(list.name, pkg.name)
  assert.deepEqual(new Set(list.files.map(f => f.path)), expected)
  const tarball = join(base, list.filename)
  reports.push({
    name: pkg.name,
    version: pkg.version,
    archive: list.filename,
    bytes: list.size,
    unpacked: list.unpackedSize,
    integrity: list.integrity,
    files: list.files.map(f => f.path),
  })
  archives.push(tarball)
  console.log(pkg.name, list.files.length, 'files', list.size, 'bytes')
}
write(join(base, 'manifest.json'), JSON.stringify(reports, null, 2) + '\n')
if (process.argv.includes('--verify')) {
  const { verify } = await import('./npm/fixture.mjs')
  const root = mkdtempSync(join(tmpdir(), 'veyra-consumer-'))
  await verify(root, archives, { offline: !process.argv.includes('--online') })
  console.log('Verified', reports.length, 'installed packages in', root)
}
