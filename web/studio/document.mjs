import {
  bases,
  hasDepthTransform,
  localVector,
  relativeTransform,
} from '../../packages/engine/transforms.mjs'
import { Stage } from '../../packages/engine/runtime.mjs'
import {
  node,
  ordered,
  readScene,
  limit,
  schema,
  withStageView,
} from '../../packages/engine/scene.mjs'
import { assetInfo, readAssets, remapClip } from '../../packages/engine/assets/index.mjs'
import { readProject, reconcile } from '../../packages/engine/prefabs/index.mjs'

const clone = level => readScene(level)
export const historyLimits = Object.freeze({
  entries: 90,
  metadata: 4 * 1024 * 1024,
  payload: 12 * 1024 * 1024,
})

// Each snapshot keeps its own editable metadata. Immutable base64 strings
// are shared across translations, animation changes and duplicated objects.
function description(level) {
  const files = level.assets?.map(({ id, name, kind, bytes }) => ({ id, name, kind, bytes }))
  return JSON.stringify({ ...level, assets: files })
}
function same(a, b) {
  return (
    description(a) === description(b) &&
    (!a.assets || a.assets.every((file, i) => file.data === b.assets[i].data))
  )
}
function stateOf(input, id) {
  const author = readProject(input)
  const { level, templates, instances } = author
  const linked = templates.length ? author : null
  const metadata = linked ? JSON.stringify({ templates, instances }).length : 0
  return { level, id, linked, size: (description(level).length + metadata) * 2 }
}
// Newly parsed JSON can contain a fresh string with identical bytes.
// Intern repeated file contents across the retained revisions while keeping
// independent, writable labels and IDs for each snapshot.
function shareFiles(doc, level) {
  if (!level.assets?.length) return
  const files = new Map()
  for (const entry of [...doc.past, ...doc.future, { level: doc.level }])
    for (const file of entry.level.assets ?? []) files.set(file.data, file)
  level.assets = level.assets.map(file => {
    const same = files.get(file.data)
    if (!same) {
      files.set(file.data, file)
      return file
    }
    const [copy] = readAssets([same])
    copy.id = file.id
    copy.name = file.name
    return copy
  })
}
export function historyCost(doc) {
  const seen = new Set((doc.level.assets ?? []).map(asset => asset.data))
  let metadata = 0,
    payload = 0
  for (const stack of [doc.past, doc.future])
    for (const entry of stack) {
      metadata += entry.size
      for (const asset of entry.level.assets ?? []) {
        if (seen.has(asset.data)) continue
        seen.add(asset.data)
        payload += 2 * asset.data.length
      }
    }
  return { entries: doc.past.length + doc.future.length, metadata, payload }
}
function remember(doc, stack, state) {
  stack.push(state)
  let cost = historyCost(doc)
  while (
    cost.entries > historyLimits.entries ||
    cost.metadata > historyLimits.metadata ||
    cost.payload > historyLimits.payload
  ) {
    const farthest = doc.past.length > doc.future.length ? doc.past : doc.future
    farthest.shift()
    cost = historyCost(doc)
  }
}
function unique(nodes, kind) {
  const ids = new Set(nodes.map(n => n.id))
  for (let i = 1; i <= limit; i++) if (!ids.has(kind + i)) return kind + i
  throw Error('This scene has no free node slots.')
}
export function family(nodes, id) {
  const descendants = new Set([id])
  for (const n of nodes) if (descendants.has(n.parent)) descendants.add(n.id)
  return descendants
}

function assetsFor(nodes, files) {
  const ids = new Set(nodes.map(n => n.asset).filter(Boolean))
  return ids.size
    ? {
        assets: readAssets(
          (files ?? []).filter(file => ids.has(file.id)),
          nodes,
        ),
      }
    : {}
}
export function branch(level, id) {
  const sorted = ordered(level),
    ids = family(sorted, id)
  const nodes = structuredClone(sorted.filter(n => ids.has(n.id)))
  if (!nodes.length) throw Error('Choose a node to copy.')
  if (nodes.some(o => o.kind === 'player')) throw Error('A scene can have only one player.')
  nodes[0].parent = null
  const actions = level.actions
    .filter(a => ids.has(a.source) && (!a.target || ids.has(a.target)))
    .map(a => ({ ...a }))
  return { nodes, actions, ...assetsFor(nodes, level.assets) }
}

// A saved group is data from another scene. Validate it in isolation so
// a missing reference cannot silently bind to an unrelated local file.
export function readGroup(input) {
  if (
    !input ||
    !Array.isArray(input.nodes) ||
    input.nodes.length < 1 ||
    input.nodes.length >= limit
  )
    throw Error('Invalid saved group size.')
  const nodes = input.nodes.map((n, i) => (i ? n : { ...n, parent: null }))
  const player = node('player', { id: unique(nodes, 'player') })
  const level = readScene({
    format: schema,
    nodes: [player, ...nodes],
    actions: input.actions,
    assets: input.assets,
  })
  const pattern = branch(level, nodes[0].id)
  if (pattern.nodes.length !== nodes.length) throw Error('A saved group needs a single root.')
  return { ...pattern, name: pattern.nodes[0].name }
}

function attach(level, source) {
  const files = (level.assets ??= [])
  const match = files.find(v => v.kind === source.kind && v.data === source.data)
  if (match) return match.id
  const [record] = readAssets([source])
  if (files.some(v => v.id === record.id)) record.id = unique(files, 'art')
  files.push(record)
  return record.id
}

function adopt(level, input, parent, point) {
  const pattern = readGroup(input)
  const idMap = new Map(),
    assets = new Map()
  for (const file of pattern.assets ?? []) assets.set(file.id, attach(level, file))
  for (const [i, n] of pattern.nodes.entries()) {
    const id = unique(level.nodes, n.kind)
    idMap.set(n.id, id)
    if (n.asset) n.asset = assets.get(n.asset)
    level.nodes.push({ ...n, id, ...(i ? { parent: idMap.get(n.parent) } : { parent, ...point }) })
  }
  for (const a of pattern.actions) {
    level.actions.push({
      ...a,
      source: idMap.get(a.source),
      target: a.target ? idMap.get(a.target) : null,
    })
  }
  return idMap.get(pattern.nodes[0].id)
}
function decorate(n, id) {
  if (n.kind === 'group') throw Error('Choose an object inside the group.')
  delete n.clip
  if (id) {
    n.asset = id
    return
  }
  for (const key of ['asset', 'scale', 'rotationX', 'rotationY', 'rotationZ']) delete n[key]
}
function addArtwork(level, asset, point) {
  const info = assetInfo(asset)
  const extent = Math.max(info.width, info.height, info.depth)
  const size = axis => Math.max(0.05, Math.round((axis / extent) * 2400) / 1000)
  const id = unique(level.nodes, 'decor')
  const name =
    asset.name
      .replace(/\.(png|glb)$/i, '')
      .trim()
      .slice(0, 64) || id
  level.nodes.push(
    node('decor', {
      ...point,
      id,
      name,
      asset: asset.id,
      width: size(info.width),
      height: size(info.height),
      depth: size(info.depth),
    }),
  )
  return id
}

export class Document {
  constructor(input) {
    const { level, linked } = stateOf(input)
    this.level = level
    this.linked = linked
    this.game = new Stage(this.level)
    this.id = this.level.nodes.find(v => v.kind === 'player').id
    this.past = []
    this.future = []
    this.revision = 0
  }
  // Only projects with components need a sidecar. The live game,
  // recordings and executable exports always receive the plain level.
  get project() {
    return this.linked ?? this.level
  }
  get selection() {
    return this.level.nodes.find(n => n.id === this.id)
  }
  get objects() {
    return ordered(this.level)
  }
  get index() {
    return this.objects.findIndex(n => n.id === this.id)
  }
  world(id = this.id) {
    if (id === null) return { x: 0, y: 0, z: 0 }
    const i = this.objects.findIndex(o => o.id === id)
    const a = this.game.vm.arrays
    if (i === -1) throw Error('Cannot locate the selected node.')
    return { x: a['item.x'][i], y: a['item.y'][i], z: a['item.z'][i] }
  }
  #replace(before, next, history, dest) {
    shareFiles(this, next.level)
    const game = new Stage(next.level)
    this.game.dispose()
    this.game = game
    this.level = next.level
    this.linked = next.linked
    this.id = this.level.nodes.some(n => n.id === next.id)
      ? next.id
      : this.level.nodes.find(n => n.kind === 'player').id
    if (history) history.pop()
    else this.future = []
    remember(this, dest, before)
    this.revision++
    return true
  }
  replace(input, id) {
    const update =
      this.linked && id && input?.format === schema ? reconcile(this.linked, input) : input
    return this.#replace(stateOf(this.project, this.id), stateOf(update, id), null, this.past)
  }
  edit(fn) {
    const level = clone(this.level),
      selected = level.nodes.find(n => n.id === this.id)
    const choice = fn(selected, level)
    const next = readScene(level)
    if (same(next, this.level)) return false
    return this.replace(next, typeof choice === 'string' ? choice : this.id)
  }
  undo() {
    if (!this.past.length) return false
    return this.#replace(stateOf(this.project, this.id), this.past.at(-1), this.past, this.future)
  }
  redo() {
    if (!this.future.length) return false
    return this.#replace(stateOf(this.project, this.id), this.future.at(-1), this.future, this.past)
  }
  add(kind, point) {
    return this.edit((s, level) => {
      const id = unique(level.nodes, kind)
      level.nodes.push(node(kind, { ...point, id }))
      return id
    })
  }
  placeAsset(source, point, applyToSelection = false, settings = {}) {
    return this.edit((selected, level) => {
      const id = typeof source === 'string' ? source : attach(level, source)
      const file = level.assets?.find(asset => asset.id === id)
      if (!file) throw Error('Missing artwork.')
      const chosen = settings.target ?? selected.id
      const object = applyToSelection ? chosen : addArtwork(level, file, point)
      const n = level.nodes.find(n => n.id === object)
      if (!n) throw Error('Choose an object for this artwork.')
      if (applyToSelection) decorate(n, id)
      if (assetInfo(file).clips.length && settings.clip !== null)
        n.clip = settings.clip ?? { index: 0 }
      if (settings.scale !== undefined) n.scale = settings.scale
      return object
    })
  }
  replaceAsset(id, source) {
    const next = readProject(this.project)
    const files = next.level.assets ?? []
    const i = files.findIndex(file => file.id === id)
    if (i < 0) throw Error('Missing artwork.')
    const [asset] = readAssets([source])
    const before = assetInfo(files[i]),
      after = assetInfo(asset)
    // Update the defaults as well as local overrides in one undo step.
    for (const group of [next.level, ...next.templates]) {
      for (const n of group.nodes)
        if (n.asset === id && n.clip) n.clip = remapClip(n.clip, before, after)
    }
    asset.id = id
    files[i] = asset
    if (same(next.level, this.level)) return false
    return this.replace(next, this.id)
  }
  detachAsset() {
    return this.edit(n => decorate(n, null))
  }
  removeAsset(id) {
    return this.edit((selected, level) => {
      for (const n of level.nodes) if (n.asset === id) decorate(n, null)
      level.assets = level.assets?.filter(asset => asset.id !== id)
    })
  }
  setView(mode) {
    if (this.level.mode === mode) return false
    return this.replace(withStageView(this.level, mode), this.id)
  }
  reparent(id) {
    const at = this.world(),
      offset = this.world(id)
    const frames = bases(this.objects, false)
    const parent = frames.get(id)
    if (this.level.mode === '2d') {
      // In projection the VM correctly reports zero depth. Reparenting
      // must use the authored depth of each ancestor at tick zero instead.
      if (hasDepthTransform(this.selection))
        throw Error('Switch to 3D to change the parent of a tilted object.')
      const all = new Map(this.level.nodes.map(n => [n.id, n]))
      const depthAtStart = key => {
        let z = 0
        for (let n = all.get(key); n; n = all.get(n.parent)) {
          const p = all.get(n.parent)
          if (p && hasDepthTransform(p))
            throw Error('Switch to 3D to change a parent that tilts out of the side view.')
          const travel = n.axis === 'z' ? n.travel * Math.sin(Math.PI * 2 * n.phase) : 0
          z += (n.z + travel) * (frames.get(n.parent)?.[8] ?? 1)
        }
        return z
      }
      at.z = depthAtStart(this.id)
      offset.z = depthAtStart(id)
    }
    const local = localVector(parent, {
      x: at.x - offset.x,
      y: at.y - offset.y,
      z: at.z - offset.z,
    })
    return this.edit(obj => {
      const current = frames.get(obj.id)
      const transformed = current || parent || frames.has(obj.parent)
      if (obj.kind !== 'player' && (current || parent)) {
        const t = relativeTransform(parent, current, obj.id)
        if (t) obj.transform = t
        else delete obj.transform
      }
      obj.parent = id
      for (const key of ['x', 'y', 'z']) {
        const delta = local[key]
        obj[key] =
          transformed || (key === 'z' && this.level.mode === '2d')
            ? delta
            : Math.round(delta * 1000) / 1000
      }
      if (obj.axis !== 'none') obj[obj.axis] -= obj.travel * Math.sin(Math.PI * 2 * obj.phase)
    })
  }
  duplicate() {
    return this.edit((s, level) =>
      adopt(level, branch(level, s.id), s.parent, { x: s.x + 1.5, y: s.y, z: s.z }),
    )
  }
  paste(pattern, point) {
    return this.edit((s, level) => adopt(level, pattern, null, point))
  }
  remove() {
    const ids = family(this.objects, this.id)
    return this.edit((selected, level) => {
      if (level.nodes.some(n => n.kind === 'player' && ids.has(n.id)))
        throw Error('Keep one player. Move it out of this group first.')
      level.nodes = level.nodes.filter(n => !ids.has(n.id))
      level.actions = level.actions.filter(a => !ids.has(a.source) && !ids.has(a.target))
      return selected.parent ?? level.nodes[0].id
    })
  }
  applyScript(text) {
    if (text === this.level.script) return
    const next = clone({ ...this.level, script: text })
    const previous = stateOf(this.project, this.id)
    this.game.script(next.script)
    this.level = next
    if (this.linked) this.linked = { ...this.linked, level: this.level }
    this.future = []
    remember(this, this.past, previous)
    this.revision++
  }
  noteRollback() {
    this.level = this.game.level
    if (this.linked) this.linked = { ...this.linked, level: this.level }
    this.past.pop()
    this.future = []
    this.revision++
  }
}
