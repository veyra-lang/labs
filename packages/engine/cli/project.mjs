// Read a game folder. game.json is data, the .vey files are the program.
// Nothing in this module runs code from the folder.
import { readFileSync as read, lstatSync, realpathSync, existsSync, statSync } from 'node:fs'
import { join, resolve, relative, isAbsolute, basename, sep } from 'node:path'
import { compile } from '@veyra-lang/veyra'
import { localSources } from '@veyra-lang/veyra/sources'
import { gameLimits, gameSources, readGame } from '../play/index.mjs'
import { physicsSource } from '../physics/index.mjs'
import { physics3Source } from '../physics3/index.mjs'
import { navSource } from '../nav/index.mjs'
import { Simulation } from '../app/simulation.mjs'

export const format = 'veyra.app.1'
const MiB = 1048576
/** Kernels a game may name under `libraries`, ahead of its own files. */
export const libraries = {
  physics: options => physicsSource('', options),
  physics3: options => physics3Source('', options),
  nav: options => navSource('', options),
}
const settings = ['format', 'libraries', 'modules', 'pointer', 'limits', 'replays']
const projectKeys = [
  'name',
  'goal',
  'instructions',
  'width',
  'height',
  'hz',
  'portrait',
  'surface',
  'background',
  'entry',
  'parameters',
  'objects',
  'actions',
  'values',
  'outcome',
  'graphics',
  'events',
  'sounds',
  'assets',
]

export class ProjectError extends Error {
  constructor(message, details = {}) {
    super(message)
    this.name = 'ProjectError'
    Object.assign(this, details)
  }
}
export function inside(root, path) {
  const target = resolve(root, path)
  const rest = relative(root, target)
  if (!rest || rest.startsWith('..' + sep) || rest === '..' || isAbsolute(rest))
    throw new ProjectError('Keep ' + path + ' inside the game folder.')
  return target
}
function file(root, path, limit = 6 * MiB) {
  const target = inside(root, path)
  const info = lstatSync(target, { throwIfNoEntry: false })
  if (!info) throw new ProjectError('Missing file ' + path + '.', { file: path })
  if (!info.isFile() || info.size > limit)
    throw new ProjectError('Use a regular file under ' + limit + ' bytes for ' + path + '.', {
      file: path,
    })
  // Reject a directory symlink that left the game root before loading
  // any declared unit or using it as the base for a relative import.
  inside(root, realpathSync(target))
  return read(target, 'utf8')
}
function whole(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw new ProjectError(name + ' must be an integer from ' + min + ' to ' + max + '.', {
      file: 'game.json',
    })
  return value
}
function line(text, offset) {
  const before = text.slice(0, offset).split('\n')
  return { line: before.length, column: before.at(-1).length + 1 }
}
function parse(text) {
  try {
    return JSON.parse(text)
  } catch (error) {
    const at = /position (\d+)/.exec(error.message)
    throw new ProjectError('game.json is not valid JSON. ' + error.message, {
      file: 'game.json',
      ...(at ? line(text, Number(at[1])) : {}),
    })
  }
}

/** Load and validate a game folder without compiling it. */
export function loadProject(folder = '.') {
  const dir = resolve(folder)
  if (
    !statSync(dir, { throwIfNoEntry: false })?.isDirectory() ||
    !existsSync(join(dir, 'game.json'))
  )
    throw new ProjectError('No game.json in ' + dir + '.', {
      hint: 'Run this inside a game folder, or create one with veyra-engine new my-game.',
    })
  const root = realpathSync(dir)
  const config = parse(file(root, 'game.json'))
  if (config?.format !== format)
    throw new ProjectError('Expected "format": "' + format + '" in game.json.', {
      file: 'game.json',
    })
  const unknown = Object.keys(config).filter(k => !settings.includes(k) && !projectKeys.includes(k))
  if (unknown.length)
    throw new ProjectError('Unknown setting ' + unknown.join(', ') + ' in game.json.', {
      file: 'game.json',
      hint: 'Known settings are ' + [...settings, ...projectKeys].join(', ') + '.',
    })
  const kernels = Object.entries(config.libraries ?? {}).map(([name, options]) => {
    if (!Object.hasOwn(libraries, name))
      throw new ProjectError('Unknown library ' + name + '.', {
        file: 'game.json',
        hint: 'Choose from ' + Object.keys(libraries).join(', ') + '.',
      })
    try {
      return { name: name + '.vey', source: libraries[name](options === true ? {} : options) }
    } catch (error) {
      throw new ProjectError('libraries.' + name + '. ' + error.message, { file: 'game.json' })
    }
  })
  if (config.modules !== undefined && !Array.isArray(config.modules))
    throw new ProjectError('Use a list of .vey files for modules.', { file: 'game.json' })
  const entry = join(root, 'rules.vey')
  const rules = file(root, 'rules.vey')
  const earlier = (config.modules ?? []).map(path => ({
    source: file(root, path),
    name: inside(root, path),
  }))
  let files
  try {
    files = localSources(
      [...earlier, { name: entry, source: rules }],
      undefined,
      gameLimits.modules + 1 - kernels.length,
    )
  } catch (error) {
    throw new ProjectError(error.message, {
      file: error.file ? relative(root, error.file) : 'rules.vey',
      line: error.line,
      column: error.column,
      code: error.code,
    })
  }
  if (files.at(-1).name !== entry)
    throw new ProjectError('Keep rules.vey last. A helper cannot import the game entry.')
  const modules = files.slice(0, -1).map(({ name, source }) => ({
    name: basename(name),
    path: relative(root, name).split(sep).join('/'),
    source,
  }))
  const limits = config.limits ?? {}
  const memory = whole(limits.memory ?? 16, 'limits.memory in MiB', 1, 256)
  const fuel = whole(limits.fuel ?? 50000000, 'limits.fuel', 1000, 2147483647)
  const size = whole(limits.size ?? 2048, 'limits.size in KiB', 1, 65536)
  let project
  try {
    project = readGame({
      ...Object.fromEntries(projectKeys.filter(k => k in config).map(k => [k, config[k]])),
      format: 'veyra.game.1',
      hz: config.hz ?? 60,
      modules: [...kernels, ...modules.map(({ name, source }) => ({ name, source }))],
      source: rules,
    })
  } catch (error) {
    if (error instanceof ProjectError) throw error
    throw new ProjectError(error.message, { file: 'game.json' })
  }
  return {
    dir: root,
    project,
    fuel,
    memory: memory * MiB,
    size: size * 1024,
    pointer: config.pointer === true,
    /** Shown to a person instead of the internal module names. */
    paths: new Map([['rules.vey', 'rules.vey'], ...modules.map(m => [m.name, m.path])]),
  }
}

/** Compile the rules. Compiler messages keep the file, line and column. */
export function compileGame(game, options = {}) {
  try {
    return compile(gameSources(game.project), {
      maxBytes: game.memory,
      fuel: true,
      simd: false,
      optimize: 'speed',
      ...options,
    })
  } catch (error) {
    if (error.file) error.file = game.paths.get(error.file) ?? error.file
    throw error
  }
}
/** Compile and start a game in Node. Pass the result of loadProject or a folder. */
export function openGame(folder = '.') {
  const game = typeof folder === 'string' ? loadProject(folder) : folder
  const { bytes } = compileGame(game)
  return new Simulation(game.project, bytes, { fuel: game.fuel })
}
export { gameLimits }
