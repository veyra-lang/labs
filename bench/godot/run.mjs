// Compare equivalent code inside one Godot process. No downloads. A
// macOS release build requires the 4.8 macOS export template on this host.
import '../../tools/lib/studio-source.mjs'
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { arch, platform, release, cpus } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  writeFileSync as write,
  copyFileSync as copy,
  readdirSync as ls,
} from 'node:fs'
import { strict as assert } from 'node:assert'
import { verify, signatures } from './verify.mjs'
const { buildGodot, macPreset } = await import('../../packages/studio/godot/index.mjs')
const [binary, ...flags] = process.argv.slice(2)
if (!binary || binary.startsWith('-') || flags.some(k => !['--editor', '--record'].includes(k)))
  throw Error('Use node bench/godot/run.mjs PATH_TO_GODOT [--editor] [--record]')
const godot = resolve(binary)
const editor = flags.includes('--editor')
if (!editor && process.platform !== 'darwin')
  throw Error('Use --editor to run without the macOS export step.')
const root = fileURLToPath(new URL('../..', import.meta.url))
const tmp = join(root, '.tmp')
mkdirSync(tmp, { recursive: true })
const out = mkdtempSync(join(tmp, 'engine-study-'))
const dir = join(out, 'study')
mkdirSync(dir)
mkdirSync(join(dir, '.godot'))
const lines = [],
  libraries = {}
console.log('Study', dir)
for (const [name, budget] of [
  ['VeyraBatch', 0],
  ['VeyraChecked', 3000000],
]) {
  const folder = join(out, name)
  const project = buildGodot(read(join(root, 'bench/godot/work.vey'), 'utf8'), folder, {
    className: name,
    kernel: true,
    budget,
    godot,
  })
  const lib = join(dir, name)
  mkdirSync(lib)
  mkdirSync(join(lib, 'bin'))
  const so = ls(join(folder, 'bin'))[0]
  copy(project.binary, join(lib, 'bin', so))
  copy(join(folder, 'veyra.gdextension'), join(lib, 'veyra.gdextension'))
  libraries[name] = {
    budget,
    c: createHash('sha256')
      .update(read(join(folder, 'source/game.c')))
      .digest('hex'),
  }
  lines.push('res://' + name + '/veyra.gdextension')
}
write(join(dir, '.godot/extension_list.cfg'), lines.join('\n') + '\n')
write(join(dir, '.godot/.gdignore'), '')
for (const f of ['study.gd', 'work.gd']) copy(join(root, 'bench/godot', f), join(dir, f))
write(
  join(dir, 'project.godot'),
  `config_version=5
[application]
config/name="VeyraStudy"
run/main_scene="res://main.tscn"
config/features=PackedStringArray("4.8","GL Compatibility")
[rendering]
renderer/rendering_method="gl_compatibility"
textures/vram_compression/import_etc2_astc=true
`,
)
write(
  join(dir, 'main.tscn'),
  `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://study.gd" id="1"]

[node name="Timer" type="Node"]
script=ExtResource("1")
`,
)
function run(label, exe, args) {
  const r = spawnSync(exe, args, {
    cwd: dir,
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 16 << 20,
  })
  const text = r.stdout + '\n' + r.stderr
  write(join(out, label + '.txt'), text)
  assert.equal(r.status, 0, label + ' ' + (r.error ?? r.signal ?? '') + ' ' + text.slice(-1700))
  const other = text.replaceAll(
    'ERROR: Condition "ret != noErr" is true. Returning: ""\n   at: get_system_ca_certificates (platform/macos/os_macos.mm:1015)',
    '',
  )
  if (/ERROR:|Warning treated as error|Parse Error|WARNING: .*leaked|Invalid call/.test(other))
    throw Error(label + ' ' + other.slice(-1360))
  return r.stdout
}
const base = ['--headless', '--no-header', '--path', '.']
run('import', godot, [...base, '--import'])
let program = godot
if (!editor) {
  write(join(dir, 'export_presets.cfg'), macPreset('VeyraStudy'))
  const releaseApp = join(out, 'Study.app')
  run('release', godot, [...base, '--export-release', 'macOS', releaseApp])
  const p = join(releaseApp, 'Contents/MacOS')
  const candidates = ls(p)
  assert.equal(candidates.length, 1)
  program = join(p, candidates[0])
}
const events = run(
  'timing',
  program,
  editor ? [...base, '--quit-after', '3'] : ['--headless', '--no-header', '--quit-after', '3'],
)
const line = events.split('\n').find(l => l.startsWith('GODOT_BENCH '))
assert(line, 'The game did not return a timing record')
const results = JSON.parse(line.slice(12))
assert.equal(results.release, !editor, 'Unexpected release mode')
const report = {
  ...results,
  when: new Date().toISOString(),
  os: platform() + ' ' + arch() + ' ' + release(),
  cpu: cpus()[0].model,
  cc: run('cc', process.env.CC || 'cc', ['--version']).split('\n')[0],
  sources: signatures(),
  variants: ['GDScript', 'Veyra', 'Veyra with budget'],
  libraries,
}
const verified = verify(report)
for (const result of verified)
  console.log(
    result.id,
    result.medians.map(v => v.toFixed(1) + ' ns').join(', '),
    'relative to GDScript',
    (result.medians[0] / result.medians[1]).toFixed(2),
  )
const path =
  flags.includes('--record') && !editor ? join(root, 'results/godot.json') : join(out, 'godot.json')
write(path, JSON.stringify(report, null, 2) + '\n')
console.log('Wrote', path)
