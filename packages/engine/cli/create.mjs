// Create a game folder that already runs, tests and records.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync as read,
  readdirSync,
  statSync,
  symlinkSync,
  writeFileSync as write,
} from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Simulation } from '../app/simulation.mjs'
import { drive, replayText, selectPlayer, toReplay } from './play.mjs'
import { compileGame, loadProject, ProjectError } from './project.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const engine = resolve(here, '..')
export const templates = {
  '2d': 'Moth Garden. Collect pollen between the thorns before dawn.',
  '3d': 'Marble Yard. Roll a marble over floating stones, scatter crates, light the lamps.',
}
function link(target, path, type) {
  mkdirSync(dirname(path), { recursive: true })
  symlinkSync(type === 'file' ? relative(dirname(path), target) : target, path, type)
}
// The same links that npm makes for a folder dependency. They let the game
// run at once, also offline, and npm install accepts them later.
export function linkEngine(dir) {
  const modules = join(dir, 'node_modules')
  const windows = process.platform === 'win32'
  const compiler = resolve(
    dirname(fileURLToPath(import.meta.resolve('@veyra-lang/veyra/package.json'))),
  )
  const kind = windows ? 'junction' : 'dir'
  link(engine, join(modules, '@veyra-lang/engine'), kind)
  link(compiler, join(modules, '@veyra-lang/veyra'), kind)
  mkdirSync(join(modules, '.bin'), { recursive: true })
  for (const [name, script] of [
    ['veyra-engine', 'engine/cli/main.mjs'],
    ['veyra', 'veyra/src/cli.mjs'],
  ]) {
    const bin = join(modules, '.bin', name)
    if (windows)
      write(
        bin + '.cmd',
        '@node "%~dp0\\..\\@veyra-lang\\' + script.replaceAll('/', '\\') + '" %*\r\n',
      )
    else symlinkSync('../@veyra-lang/' + script, bin)
  }
}
function copy(from, to, words) {
  for (const name of readdirSync(from)) {
    const source = join(from, name),
      // npm would drop a real .gitignore from a package.
      target = join(to, name === 'gitignore' ? '.gitignore' : name)
    if (statSync(source).isDirectory()) {
      mkdirSync(target, { recursive: true })
      copy(source, target, words)
    } else if (/\.(mjs|md|json|css|vey)$|gitignore$/.test(name))
      write(
        target,
        read(source, 'utf8').replaceAll(/__([A-Z]+)__/g, (all, key) => words[key] ?? all),
        { flag: 'wx' },
      )
    else cpSync(source, target)
  }
}
export async function createGame(folder, { template = '2d', name } = {}) {
  const start = performance.now()
  if (!Object.hasOwn(templates, template)) throw new ProjectError('Choose the template 2d or 3d.')
  const dir = resolve(folder)
  if (existsSync(dir) && (!statSync(dir).isDirectory() || readdirSync(dir).length))
    throw new ProjectError('Choose a new or empty folder. ' + folder + ' already has files.')
  if (name !== undefined && !/^[^\x00-\x1f"\\]{1,120}$/.test(name))
    throw new ProjectError('Use a name of 1 to 120 plain characters.')
  const id =
    basename(dir)
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^[-._]+|-+$/g, '') || 'game'
  const near = relative(dir, engine).replaceAll('\\', '/')
  const words = {
    ID: id,
    NAME: name ?? templates[template].split('.')[0],
    ENGINE: 'file:' + near,
  }
  mkdirSync(dir, { recursive: true })
  copy(join(here, 'templates/common'), dir, words)
  copy(join(here, 'templates', template), dir, words)
  linkEngine(dir)
  // The first regression case is a real run of the bundled bot.
  const game = loadProject(dir)
  const sim = new Simulation(game.project, compileGame(game).bytes, { fuel: game.fuel })
  const player = await selectPlayer(game, { seed: 1 })
  const run = drive(game, sim, player.open(sim), { ticks: player.ticks })
  if (run.outcome !== 'won') throw Error('The template bot did not win. ' + run.outcome)
  mkdirSync(join(dir, 'replays'))
  write(join(dir, 'replays/first-win.json'), replayText(toReplay(game, run)))
  const files = list(dir)
  return {
    ok: true,
    directory: dir,
    template,
    name: game.project.name,
    files,
    replay: {
      file: 'replays/first-win.json',
      outcome: run.outcome,
      ticks: run.ticks,
      hash: run.hash,
    },
    seconds: Number(((performance.now() - start) / 1000).toFixed(2)),
  }
}
function list(dir, base = '') {
  return readdirSync(join(dir, base))
    .filter(name => name !== 'node_modules')
    .flatMap(name => {
      const path = base ? base + '/' + name : name
      return statSync(join(dir, path)).isDirectory() ? list(dir, path) : [path]
    })
    .sort()
}
