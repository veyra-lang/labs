import { descendants, instanceFor, readProject, templateFor, wired } from './format.mjs'
import { ordered } from '../scene.mjs'
import { idIndex } from './author.mjs'

// A motion path and a sine axis are exclusive. Treat the whole motion as
// one edit. An asset and its fitting angles similarly move as a unit.
const groups = {
  name: ['name'],
  color: ['color'],
  parent: ['parent'],
  x: ['x'],
  y: ['y'],
  z: ['z'],
  width: ['width'],
  height: ['height'],
  depth: ['depth'],
  force: ['force'],
  channel: ['channel'],
  transform: ['transform'],
  motion: ['axis', 'travel', 'duration', 'phase', 'track'],
  artwork: ['asset', 'scale', 'rotationX', 'rotationY', 'rotationZ', 'clip'],
}
const placement = new Set(['parent', 'x', 'y', 'z'])
export const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)
const value = (n, fields) =>
  fields.length === 1
    ? n[fields[0]]
    : Object.fromEntries(fields.filter(k => n[k] !== undefined).map(k => [k, n[k]]))

export function differences(before, after, root = false) {
  const result = []
  for (const [field, keys] of Object.entries(groups)) {
    if (root && placement.has(field)) continue
    if (keys.every(k => same(before[k], after[k]))) continue
    result.push({
      id: after.id,
      name: after.name,
      field,
      before: value(before, keys),
      after: value(after, keys),
    })
  }
  return result
}
export function preserve(target, current, changes) {
  for (const { field } of changes)
    for (const key of groups[field]) {
      if (current[key] === undefined) delete target[key]
      else target[key] = current[key]
    }
}

// Resolve a template against one copy. A deliberately omitted part also
// omits any event whose source or target is that part.
export function resolve(template, instance, root) {
  const ids = new Map(instance.parts)
  const channel = new Map(instance.channels),
    external = new Map(instance.targets)
  const nodes = new Map()
  for (const n of template.nodes) {
    const id = ids.get(n.id)
    if (id == null) continue
    const copy = {
      ...n,
      id,
      ...(n.parent
        ? { parent: ids.get(n.parent) }
        : { parent: root.parent, x: root.x, y: root.y, z: root.z }),
      ...(wired(n) ? { channel: channel.get(n.channel) } : {}),
    }
    nodes.set(id, copy)
  }
  const actions = []
  for (const a of template.actions) {
    const source = ids.get(a.source)
    const target =
      a.target == null ? null : ids.has(a.target) ? ids.get(a.target) : external.get(a.target)
    if (!source || (a.target && !target)) continue
    actions.push({
      ...a,
      source,
      target,
      ...(a.do === 'open' ? { value: channel.get(a.value) } : {}),
    })
  }
  return { nodes, actions }
}
export function bySource(actions) {
  const map = new Map()
  for (const a of actions) {
    if (!map.has(a.source)) map.set(a.source, [])
    map.get(a.source).push(a)
  }
  return map
}
export function variation(level, template, instance) {
  const current = idIndex(level)
  const family = descendants(ordered(level), instance.root)
  const expected = resolve(template, instance, current.get(instance.root))
  const local = new Map(),
    details = [],
    added = []
  const expectedRules = bySource(expected.actions)
  const rules = bySource(level.actions)
  const ruleOverrides = new Set()
  const slots = new Map(instance.parts)
  for (const part of template.nodes) {
    const id = slots.get(part.id)
    if (id === null) {
      details.push({
        id: part.id,
        name: part.name,
        field: 'removed',
        before: part.kind,
        after: null,
      })
      continue
    }
    const item = current.get(id)
    const changes = differences(expected.nodes.get(id), item, id === instance.root)
    if (changes.length) {
      local.set(id, changes)
      details.push(...changes)
    }
    const a = expectedRules.get(id) ?? [],
      b = rules.get(id) ?? []
    if (!same(a, b)) {
      ruleOverrides.add(id)
      details.push({ id, name: item.name, field: 'actions', before: a, after: b })
    }
  }
  for (const id of family)
    if (!expected.nodes.has(id)) {
      const n = current.get(id)
      added.push(id)
      details.push({ id, name: n.name, field: 'added', before: null, after: n.kind })
    }
  return { details, added, local, ruleOverrides, family }
}
export function inspect(input, id) {
  const project = readProject(input)
  const instance = instanceFor(project, id)
  if (!instance) return null
  const template = templateFor(project, instance.template)
  const { details } = variation(project.level, template, instance)
  return { instance, template, overrides: details }
}
