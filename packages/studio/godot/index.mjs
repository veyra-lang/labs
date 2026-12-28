import { execFileSync as exec } from 'node:child_process'
import {
  mkdirSync,
  writeFileSync as write,
  readFileSync as read,
  copyFileSync as copy,
  lstatSync,
  rmSync,
  mkdtempSync,
  readdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { bakeScene } from '@veyra-lang/engine/mesh'
import { generateBoard } from '../desktop/bridge.mjs'
import { generateStage } from '../desktop/stage.mjs'
import { kernel } from './methods.mjs'
import { gameBindings } from './game.mjs'
import { projectFiles } from './project.mjs'

const template = name => read(new URL(name, import.meta.url), 'utf8')
function verifyAPI(raw, className) {
  const api = JSON.parse(raw),
    h = api.header
  if (h.version_major !== 4 || h.version_minor !== 8)
    throw Error('Use Godot 4.8 to build this extension.')
  const record = api.builtin_class_sizes.find(
    v => v.build_configuration === (h.precision === 'single' ? 'float_64' : 'double_64'),
  )
  for (const [name, n] of [
    ['String', 8],
    ['StringName', 8],
    ['PackedFloat64Array', 16],
  ]) {
    if (record?.sizes.find(o => o.name === name)?.size !== n)
      throw Error('Unexpected size for ' + name + '.')
  }
  if ([...api.classes, ...api.builtin_classes, ...api.singletons].some(x => x.name === className)) {
    throw Error(
      'A built-in Godot type already uses ' + className + '. Choose a project-specific class name.',
    )
  }
  const object = api.classes.find(c => c.name === 'Object')
  const array = api.builtin_classes.find(c => c.name === 'PackedFloat64Array')
  if (
    object?.constants.find(c => c.name === 'NOTIFICATION_POSTINITIALIZE')?.value !== 0 ||
    object?.methods.find(m => m.name === 'notification')?.hash !== 4023243586 ||
    array?.methods.find(m => m.name === 'resize')?.hash !== 848867239 ||
    array?.methods.find(m => m.name === 'size')?.hash !== 3173160232
  )
    throw Error('Unexpected Godot ABI. Rebuild with the official 4.8 editor.')
  return h.version_full_name
}

export function target(className = 'VeyraKernel') {
  if (typeof className !== 'string' || !/^[A-Z][A-Za-z0-9_]{1,63}$/.test(className))
    throw Error('Use an ASCII class name.')
  const arch = { arm64: 'arm64', x64: 'x86_64' }[process.arch]
  const system = { linux: 'linux', darwin: 'macos', win32: 'windows' }[process.platform]
  if (!arch || !system)
    throw Error('Use a 64-bit x86 or ARM build of Node on Linux, Windows or macOS.')
  const extension = { linux: 'so', darwin: 'dylib', win32: 'dll' }[process.platform]
  return { key: system + '.' + arch, file: 'bin/' + className + '.' + extension }
}

function command(name, args, cwd) {
  try {
    exec(name, args, {
      cwd,
      timeout: 120000,
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 8 << 20,
    })
  } catch (e) {
    const reason =
      e.code === 'ENOENT'
        ? 'Executable not found.'
        : e.stderr?.toString('utf8').trim().slice(-900) || 'Check the executable and target.'
    throw Error('Could not run ' + name + '. ' + reason, { cause: e })
  }
}

function compile(directory, isGame, options, className) {
  const godot = options.godot || 'godot'
  const binary = godot.includes('/') || godot.includes('\\') ? resolve(godot) : godot
  const sdk = mkdtempSync(join(tmpdir(), 'veyra-interface-'))
  let editor
  try {
    // Do not open the project or any editor plugins during compilation.
    for (const flag of ['--dump-gdextension-interface', '--dump-extension-api'])
      command(binary, ['--headless', flag], sdk)
    editor = verifyAPI(read(join(sdk, 'extension_api.json'), 'utf8'), className)
    copy(join(sdk, 'gdextension_interface.h'), join(directory, 'source/gdextension_interface.h'))
  } finally {
    rmSync(sdk, { recursive: true, force: true })
  }
  const { key, file } = target(className)
  mkdirSync(join(directory, 'bin'))
  const flags = [
    '-std=c11',
    options.size ? '-Os' : '-O3',
    '-ffp-contract=off',
    '-fno-math-errno',
    '-fvisibility=hidden',
  ]
  if (process.platform !== 'win32') flags.push('-fPIC')
  flags.push(
    process.platform === 'darwin' ? '-dynamiclib' : '-shared',
    'source/game.c',
    'source/binding.c',
  )
  if (isGame) flags.push('source/board.c')
  flags.push('-lm', '-o', file)
  command(process.env.CC || 'cc', flags, directory)
  write(
    join(directory, 'veyra.gdextension'),
    `[configuration]
entry_symbol = "veyra_init"
compatibility_minimum = "4.8"
reloadable = false

[libraries]
${key} = "${file}"
`,
    { flag: 'wx' },
  )
  return { platform: key, binary: join(directory, file), editor }
}

function project(input, options) {
  const kernelMode = options.kernel === true
  if (typeof input === 'string' && Buffer.byteLength(input) > 7 * 1048576)
    throw Error('The input must fit in 7 MiB.')
  if (kernelMode) {
    const name = options.className ?? 'VeyraKernel'
    if (typeof input !== 'string') throw TypeError('Supply Veyra source text for a kernel.')
    const code = kernel(input, options)
    return {
      name,
      code,
      files: {
        'source/main.vey': input,
        'interface.vdata': code['api.json'],
        ...projectFiles(name),
      },
    }
  }
  const value = typeof input === 'string' ? JSON.parse(input) : input
  const stage = value?.format === 'veyra.scene.1' || value?.format === 'veyra.replay.1'
  let meta
  const opts = {
    size: options.size === true,
    collect: m => {
      meta = m
    },
  }
  const generated = stage ? generateStage(value, opts, bakeScene) : generateBoard(value, opts)
  const name = options.className ?? 'VeyraGame'
  const code = { ...gameBindings(name), 'board.h': template('../desktop/board.h') }
  const files = {
    'source/project.json': JSON.stringify(value, null, 2) + '\n',
    ...projectFiles(name, meta, stage),
  }
  for (const [key, body] of Object.entries(generated)) {
    if (key === 'scene.zlib') files['stage.vmesh'] = body
    else code[key] = body
  }
  return { name, code, files }
}
export function macPreset(name) {
  if (typeof name !== 'string' || !/^[A-Z][A-Za-z0-9_]{1,63}$/.test(name))
    throw Error('Use an ASCII class name.')
  return `[preset.0]

name="macOS"
platform="macOS"
runnable=true
dedicated_server=false
export_filter="all_resources"
include_filter="*.vmesh,*.vdata"
exclude_filter="source/*,*.md"
encryption_include_filters=""
encryption_exclude_filters=""
encrypt_pck=false
encrypt_directory=false
script_export_mode=2

[preset.0.options]

binary_format/architecture="${process.arch === 'arm64' ? 'arm64' : 'x86_64'}"
application/bundle_identifier="io.github.veyra-lang.${name.replaceAll('_', '-').toLowerCase()}"
application/short_version="1.0"
application/version="1.0"
codesign/codesign=1
`
}

export function buildGodot(input, out, options = {}) {
  const path = resolve(out)
  if (lstatSync(path, { throwIfNoEntry: false }))
    throw Error('Choose a new directory. No existing project will be overwritten.')
  const { name, code, files } = project(input, options)
  if (process.platform === 'darwin') files['export_presets.cfg'] = macPreset(name)
  const licence = read(new URL('./LICENSE', import.meta.resolve('@veyra-lang/veyra/package.json')))
  files['code-license.vdata'] = licence
  // Only this invocation can claim the new directory. Do not remove it on
  // failure, since another process may have put files in it in the meantime.
  mkdirSync(path)
  mkdirSync(join(path, 'source'))
  for (const [key, value] of Object.entries({
    ...code,
    'binding.c': template('binding.c'),
    '.gdignore': '',
    LICENSE: licence,
  }))
    write(join(path, 'source', key), value, { flag: 'wx' })
  const result = compile(path, !options.kernel, options, name)
  // Register before the editor starts. Loading a new extension during the
  // initial scan can race with shutdown in headless imports (Godot #111048).
  mkdirSync(join(path, '.godot'))
  write(join(path, '.godot/extension_list.cfg'), 'res://veyra.gdextension\n', { flag: 'wx' })
  write(join(path, '.godot/.gdignore'), '', { flag: 'wx' })
  for (const [key, value] of Object.entries(files)) write(join(path, key), value, { flag: 'wx' })
  return {
    ...result,
    className: name,
    path,
    files: readdirSync(path, { recursive: true })
      .map(s => s.split(sep).join('/'))
      .sort(),
  }
}
