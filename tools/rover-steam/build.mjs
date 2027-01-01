import path from 'node:path'
import fs from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { stage, repo, buildGame, supported } from './stage.mjs'
import { native, inspect } from './native.mjs'
import { steamPipe } from './vdf.mjs'
import policy from './policy.cjs'

const text = { type: 'string' },
  flag = { type: 'boolean' }
const common = { out: text, 'app-id': text }
const builds = { ...common, from: text, target: text, 'stage-only': flag, cache: text }
const vdf = {
  ...common,
  'win-depot': text,
  'mac-depot': text,
  'linux-depot': text,
  mac: text,
  'emit-upload': flag,
}

function number(input, field) {
  const n = Number(input)
  if (!policy.validId(n) || String(n) !== input)
    throw Error('Supply the registered ' + field + ' as a positive decimal ID.')
  return n
}
export function options(argv) {
  const [mode, ...args] = argv
  if (!['preview', 'release', 'vdf'].includes(mode))
    throw Error('Choose preview, release or vdf. See README.md.')
  const { values: o } = parseArgs({ args, options: mode === 'vdf' ? vdf : builds })
  const preview = mode === 'preview'
  if (preview && o['app-id'] !== undefined) throw Error('A preview takes no Steam AppID.')
  const appId = preview ? 0 : number(o['app-id'], 'Steam AppID')
  const out = path.resolve(o.out || path.join(repo, '.tmp/rover-steam'))
  if (mode === 'vdf') {
    const mac = o.mac ?? 'darwin-universal'
    if (!supported.includes(mac) || !mac.startsWith('darwin-'))
      throw Error('Choose a macOS target for this depot.')
    const depots = {}
    for (const [key, target, title] of [
      ['win-depot', 'win32-x64', 'Windows'],
      ['mac-depot', mac, 'macOS'],
      ['linux-depot', 'linux-x64', 'Linux'],
    ]) {
      if (o[key] !== undefined) depots[target] = number(o[key], title + ' depot')
    }
    const ids = Object.values(depots)
    if (!ids.length) throw Error('Choose a Steam depot for at least one platform.')
    if (new Set(ids).size !== ids.length)
      throw Error('Each operating system needs a separate depot.')
    return { mode, appId, out, depots, upload: o['emit-upload'] === true }
  }
  const target = o.target ?? [process.platform, process.arch].join('-')
  if (!supported.includes(target)) throw Error('Choose ' + supported.join(', '))
  return {
    mode,
    out,
    appId,
    preview,
    target,
    from: o.from ?? process.env.VEYRA_SITE,
    cache: path.resolve(o.cache ?? path.join(out, 'cache')),
    stageOnly: o['stage-only'] === true,
  }
}
async function available(folder) {
  const exists = await fs.lstat(folder).catch(err => {
    if (err.code !== 'ENOENT') throw err
  })
  if (exists) throw Error('Output exists. Choose a new --out directory: ' + folder)
}
async function make(opts, tmp) {
  const { out, preview, appId, target, cache, stageOnly } = opts
  const destination = path.join(
    out,
    preview ? 'preview' : 'steam',
    stageOnly ? 'stage' : 'content',
    target,
  )
  await available(destination)
  const base = buildGame(tmp, opts.from, preview)
  const dir = path.join(tmp, 'app')
  const app = await stage({ base, dest: dir, appId, target, preview })
  const made = stageOnly ? { dir } : await native({ app, stage: dir, tmp, target, cache })
  await fs.mkdir(path.dirname(destination), { recursive: true })
  await fs.rename(made.dir, destination)
  console.log(
    (preview ? 'Offline preview' : 'Steam package') + ' · ' + app.version + ' · ' + target,
  )
  console.log(made.record ? path.join(destination, made.record.launcher) : destination)
}
async function scripts(opts, tmp) {
  const { out, appId, depots, upload } = opts
  const root = path.join(out, 'steam')
  const destination = path.join(root, upload ? 'upload-scripts' : 'preview-scripts')
  await available(destination)
  const records = []
  for (const target of Object.keys(depots))
    records.push(await inspect(path.join(root, 'content', target), target, false, appId))
  if (!records.every(r => r.version === records[0].version && r.inventory === records[0].inventory))
    throw Error('All depots must contain the same signed game version.')
  const files = steamPipe({ appId, depots, upload, version: records[0].version })
  await fs.mkdir(path.join(root, 'build-output'), { recursive: true })
  for (const [file, content] of files) await fs.writeFile(path.join(tmp, file), content)
  await fs.rename(tmp, destination)
  console.log('Created local VDF files. No upload or branch changes.')
  for (const r of records) console.log(r.target + ' · ' + r.launcher)
  console.log(path.join(destination, 'app_build_' + appId + '.vdf'))
}
async function main() {
  const opts = options(process.argv.slice(2))
  await fs.mkdir(opts.out, { recursive: true })
  const tmp = await fs.mkdtemp(path.join(opts.out, '.rover-'))
  try {
    if (opts.mode === 'vdf') await scripts(opts, tmp)
    else await make(opts, tmp)
  } finally {
    await fs.rm(tmp, { force: true, recursive: true })
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(err => {
    console.error('Rover Rally: ' + err.message)
    process.exitCode = 1
  })
