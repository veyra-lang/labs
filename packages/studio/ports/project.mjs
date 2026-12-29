import { lstatSync } from 'node:fs'
import { basename, join } from 'node:path'
import { assetInfo, assetLimits, importAsset, remapClip } from '@veyra-lang/engine/assets'
import { gameLimits, readGame } from '@veyra-lang/engine/play'
import { readScene } from '@veyra-lang/engine/scene'
import { localFile, readJSON } from './common.mjs'

// A Studio source archive contains both authoring files and old build products.
// Resolve only validated, direct child names. Do not execute code from the project.
function child(dir, name, optional = false) {
  if (!name || name === '.' || name === '..' || basename(name) !== name || /[\\/]/.test(name))
    throw Error('Use plain file names for project inputs.')
  const file = join(dir, name)
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (!stat && optional) return null
  if (!stat || stat.isSymbolicLink()) throw Error('Missing or linked project input ' + name)
  return file
}

function directory(dir, name) {
  const sub = child(dir, name)
  if (!lstatSync(sub).isDirectory()) throw Error('Expected the project directory ' + name)
  return sub
}

function editedProject(dir) {
  const scene = child(dir, 'scene.json', true)
  const board = child(dir, 'game.json', true)
  if (Boolean(scene) === Boolean(board))
    throw Error('Choose a Studio source folder containing either game.json or scene.json.')
  const current = (scene ? readScene : readGame)(readJSON(scene || board))
  const rules = localFile(child(dir, 'rules.vey'), scene ? 131072 : 4 * gameLimits.source).toString(
    'utf8',
  )
  if (scene) current.script = rules
  else {
    current.source = rules
    if (current.modules.length) {
      const modules = directory(dir, 'modules')
      let left = 4 * gameLimits.source - Buffer.byteLength(current.source)
      for (const entry of current.modules) {
        const source = localFile(child(modules, entry.name), left)
        entry.source = source.toString('utf8')
        left -= source.length
      }
    }
  }
  if (current.assets?.length) {
    const assets = directory(dir, 'assets')
    let left = assetLimits.sourceBytes
    current.assets = current.assets.map(asset => {
      const file = child(assets, asset.id + '.' + asset.kind)
      const data = localFile(file, Math.min(left, assetLimits.fileBytes))
      left -= data.length
      const next = importAsset(data, { id: asset.id, name: asset.name })
      if (next.kind !== asset.kind) throw Error('Keep the original asset format for ' + asset.id)
      if (scene && next.data !== asset.data) {
        const before = assetInfo(asset),
          after = assetInfo(next)
        for (const node of current.nodes)
          if (node.asset === asset.id && node.clip) node.clip = remapClip(node.clip, before, after)
      }
      return next
    })
  }
  return (scene ? readScene : readGame)(current)
}

export function readProject(path, recording) {
  const st = lstatSync(path)
  if (st.isFile()) return { project: readJSON(path), recording }
  if (!st.isDirectory()) throw Error('Use a regular JSON file or a Studio source directory.')
  const project = editedProject(path)
  const saved = recording == null ? child(path, 'recording.json', true) : null
  return { project, recording: saved ? readJSON(saved) : recording }
}
