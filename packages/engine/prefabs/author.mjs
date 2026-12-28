import { ordered, readScene } from '../scene.mjs'
import { readAssets } from '../assets/index.mjs'
import {
  channelsIn,
  descendants,
  fail,
  fresh,
  label,
  readProject,
  readPrefab,
  requireInstance,
  templateFor,
  instanceFor,
  prefabFormat,
  wired,
} from './format.mjs'

const fileIds = level => new Set((level.assets ?? []).map(f => f.id))
export const idIndex = level => new Map(level.nodes.map(n => [n.id, n]))
const point = { parent: null, x: 0, y: 0, z: 0 }

export function exportPrefab(input, id) {
  const project = readProject(input)
  const template = templateFor(project, id)
  const ids = new Set(template.nodes.map(n => n.asset).filter(Boolean))
  const assets = (project.level.assets ?? []).filter(f => ids.has(f.id))
  return readPrefab({ format: prefabFormat, template, assets })
}
export function importPrefab(input, file, name) {
  const project = readProject(input)
  const { template, assets = [] } = readPrefab(file)
  const ids = fileIds(project.level)
  const index = new Map()
  for (const asset of assets) {
    const files = (project.level.assets ??= [])
    const existing = files.find(v => v.kind === asset.kind && v.data === asset.data)
    if (existing) {
      index.set(asset.id, existing.id)
      continue
    }
    const [copy] = readAssets([asset])
    if (ids.has(asset.id)) copy.id = fresh(ids, 'art')
    else ids.add(copy.id)
    index.set(asset.id, copy.id)
    files.push(copy)
  }
  for (const n of template.nodes) if (n.asset) n.asset = index.get(n.asset)
  template.id = fresh(new Set(project.templates.map(t => t.id)), 'component')
  if (name !== undefined) template.name = label(name)
  project.templates.push(template)
  return readProject(project)
}

// Assign permanent local keys. Publishing a change keeps those keys even
// when object labels, children or sibling order have changed. An external
// action target becomes an explicit input to be bound during placement.
export function describe(project, root, previous, name) {
  const level = project.level
  const sorted = ordered(level)
  const family = descendants(sorted, root)
  const nodes = sorted.filter(n => family.has(n.id))
  if (!nodes.length) fail('selection', 'Select a scene object.', 'Выбери объект сцены.')
  if (nodes.some(o => o.kind === 'player'))
    fail(
      'player',
      'Choose a branch without the player. A scene has one player.',
      'Выбери группу без героя. В сцене только один герой.',
    )
  const original = previous ? templateFor(project, previous.template) : undefined
  const used = new Set([
    ...(original?.nodes ?? []).map(n => n.id),
    ...(original?.ports ?? []).map(p => p.key),
  ])
  const reserve = new Map((previous?.parts ?? []).map(([key, id]) => [id, key]))
  const keys = new Map(nodes.map(n => [n.id, reserve.get(n.id) ?? fresh(used, 'part')]))
  const byId = idIndex(level)
  const targetKeys = new Map((previous?.targets ?? []).map(([k, v]) => [v, k]))
  const ports = new Map()
  function target(id) {
    if (id == null) return null
    if (keys.has(id)) return keys.get(id)
    if (!ports.has(id)) {
      const n = byId.get(id)
      ports.set(id, {
        key: targetKeys.get(id) ?? fresh(used, 'socket'),
        name: n.name,
        kind: n.kind,
      })
    }
    return ports.get(id).key
  }
  const actions = level.actions.filter(a => family.has(a.source))
  const ids = channelsIn({ nodes, actions })
  const inverse = new Map((previous?.channels ?? []).map(([k, v]) => [v, k]))
  const channels = new Map()
  for (const id of ids) if (inverse.has(id)) channels.set(id, inverse.get(id))
  for (const id of ids)
    if (!channels.has(id)) {
      const taken = new Set(channels.values())
      let k = id
      if (taken.has(k)) {
        k = 0
        while (taken.has(k)) k++
      }
      channels.set(id, k)
    }
  const template = {
    id: original?.id ?? fresh(new Set(project.templates.map(t => t.id)), 'component'),
    name: label(name ?? original?.name ?? nodes[0].name),
    version: (original?.version ?? 0) + 1,
    nodes: nodes.map(n => ({
      ...n,
      id: keys.get(n.id),
      ...(n.id === root ? point : { parent: keys.get(n.parent) }),
      ...(wired(n) ? { channel: channels.get(n.channel) } : {}),
    })),
    actions: actions.map(a => ({
      ...a,
      source: keys.get(a.source),
      target: target(a.target),
      ...(a.do === 'open' ? { value: channels.get(a.value) } : {}),
    })),
    ports: [...ports.values()],
  }
  const instance = {
    root,
    template: template.id,
    parts: [...keys].map(([id, k]) => [k, id]),
    channels: [...channels].map(([id, k]) => [k, id]),
    targets: [...ports].map(([id, p]) => [p.key, id]),
  }
  return { template, instance }
}
export function capture(input, nodeId, name) {
  const project = readProject(input)
  if (instanceFor(project, nodeId))
    fail(
      'linked',
      'This part is already linked. Save the copy as a variant to make a separate component.',
      'Деталь уже связана. Сохрани копию как вариант, чтобы создать отдельный компонент.',
    )
  const { template, instance } = describe(project, nodeId, null, name)
  project.templates.push(template)
  project.instances.push(instance)
  return readProject(project)
}
export function fork(input, nodeId, name) {
  const project = readProject(input)
  const owner = requireInstance(project, nodeId)
  project.instances.splice(project.instances.indexOf(owner), 1)
  return capture(project, owner.root, label(name))
}
export function detach(input, nodeId) {
  const project = readProject(input)
  const owner = requireInstance(project, nodeId)
  project.instances.splice(project.instances.indexOf(owner), 1)
  return project
}
export function forget(input, id) {
  const project = readProject(input)
  templateFor(project, id)
  project.instances = project.instances.filter(i => i.template !== id)
  project.templates = project.templates.filter(t => t.id !== id)
  return project
}

// Call after an ordinary inspector edit. Deletions are remembered as null
// links so that recycling a scene ID cannot bring a removed part back. An
// asset deleted from the whole project is also removed from its templates.
export function reconcile(input, edited) {
  const project = readProject(input)
  const level = readScene(edited)
  const byId = idIndex(level)
  // A normal object deletion in Studio also removes rules referring to it.
  // Never silently erase a surviving outsider's behaviour together with a
  // component part. An explicit unbind, rule edit or unlink must come first.
  for (const { source, target } of project.level.actions) {
    if (!target || byId.has(target) || (source && !byId.has(source))) continue
    const owner = instanceFor(project, target)
    if (owner && owner !== instanceFor(project, source)) {
      const name = project.level.nodes.find(n => n.id === target).name
      fail(
        'reference',
        'An event outside this copy still uses ' +
          name +
          '. Change the event or unlink this copy first.',
        'Деталь «' +
          name +
          '» нужна событию вне копии. Сначала измени событие или отвяжи эту копию.',
      )
    }
  }
  project.instances = project.instances.filter(item => byId.has(item.root))
  for (const instance of project.instances)
    for (const pair of instance.parts) if (!byId.has(pair[1])) pair[1] = null
  const assets = fileIds(level)
  for (const template of project.templates)
    for (const n of template.nodes)
      if (n.asset && !assets.has(n.asset))
        for (const field of ['asset', 'scale', 'rotationX', 'rotationY', 'rotationZ', 'clip'])
          delete n[field]
  return readProject({ ...project, level })
}
