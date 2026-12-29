import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  lstatSync,
  readFileSync as read,
  readdirSync,
  mkdirSync,
  writeFileSync as write,
} from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { readGame, Game } from '@veyra-lang/engine/play'
import { Stage } from '@veyra-lang/engine/runtime'
import { readScene } from '@veyra-lang/engine/scene'

export const sha = bytes => createHash('sha256').update(bytes).digest('hex')
export const pretty = obj => JSON.stringify(obj, null, 2) + '\n'
export const template = file => read(new URL('./templates/' + file, import.meta.url), 'utf8')
export const ownFile = file => read(new URL('./runtime/' + file, import.meta.url))
export const license = () =>
  read(new URL('./LICENSE', import.meta.resolve('@veyra-lang/veyra/package.json')))
export function put(dir, name, data, executable = false) {
  const file = join(dir, name)
  mkdirSync(dirname(file), { recursive: true })
  write(file, data, { flag: 'wx', mode: executable ? 0o755 : 0o644 })
}
export function localFile(path, limit = 7 * 1048576) {
  const stat = lstatSync(path)
  if (!stat.isFile() || stat.size > limit)
    throw Error('Expected a regular project file within the input size limit.')
  return read(path)
}
export function readJSON(path, limit) {
  return JSON.parse(localFile(path, limit))
}
export function inventory(base, dir = base) {
  const out = []
  for (const name of readdirSync(dir).sort()) {
    const file = join(dir, name)
    const stat = lstatSync(file)
    if (stat.isDirectory()) out.push(...inventory(base, file))
    else if (stat.isFile())
      out.push({
        path: relative(base, file).split(sep).join('/'),
        bytes: stat.size,
        sha256: sha(read(file)),
      })
    else throw Error('Unexpected non-regular file in export.')
  }
  return out
}
export function run(tool, args, cwd, timeout = 240000) {
  try {
    return execFileSync(tool, args, {
      cwd,
      encoding: 'utf8',
      timeout,
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 12 * 1048576,
    }).trim()
  } catch (e) {
    const message = (e.stderr || e.stdout || e.code || 'failed').toString().trim().slice(-2400)
    throw Error(tool + ' failed. ' + message)
  }
}
export function validate(input, recording) {
  const raw = typeof input === 'string' ? JSON.parse(input) : input
  if (!raw || typeof raw !== 'object' || Buffer.byteLength(JSON.stringify(raw)) > 7 * 1048576)
    throw Error('Choose a Studio project or recording up to 7 MiB.')
  const stage = ['veyra.scene.1', 'veyra.replay.1'].includes(raw.format)
  const isReplay = ['veyra.replay.1', 'veyra.game-replay.1'].includes(raw.format)
  if (!stage && !isReplay && raw.format !== 'veyra.game.1')
    throw Error('Unknown Studio project format.')
  if (isReplay && recording) throw Error('Pass one recording only.')
  const key = stage ? 'scene' : 'project'
  const project = (stage ? readScene : readGame)(isReplay ? raw[key] : raw)
  const tape = isReplay ? raw : recording
  let build = project
  if (tape) {
    if (
      tape.format !== (stage ? 'veyra.replay.1' : 'veyra.game-replay.1') ||
      !tape.state ||
      !tape.state.tick
    )
      throw Error('Supply a recording with a non-empty final state for this project type.')
    // Explicit project files own all rules and assets. A recording only supplies inputs and expected observations.
    build = { format: tape.format, [key]: project, commands: tape.commands, state: tape.state }
    const game = (stage ? Stage : Game).fromReplay(build)
    try {
      if (!isDeepStrictEqual({ ...game.state }, { ...tape.state }))
        throw Error('Recording has extra or missing observations.')
    } finally {
      game.dispose()
    }
  }
  const name = project.name.split('|')[0].trim() || 'Veyra Game'
  return {
    project,
    build,
    name,
    stage,
    recordedTicks: tape?.state.tick ?? 0,
    hash: sha(JSON.stringify(project)),
  }
}
export function appIdentifier(id, hash) {
  if (id === undefined) return 'game.veyra.p' + hash.slice(0, 16)
  if (
    typeof id !== 'string' ||
    id.length > 150 ||
    !/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/.test(id)
  )
    throw Error('Use an application identifier such as com.example.mygame.')
  return id
}
export function xml(text) {
  return text
    .replace(/[\x00-\x1f]/g, ' ')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}
