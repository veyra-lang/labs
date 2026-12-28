import { limit, ordered, readScene, defaultRules } from '../scene.mjs'
import {
  channel,
  channelsIn,
  descendants,
  fail,
  fresh,
  identifier,
  instanceFor,
  invalid,
  links,
  prefabLimits,
  readProject,
  requireInstance,
  targetFor,
  templateFor,
} from './format.mjs'
import { describe, idIndex } from './author.mjs'
import { bySource, differences, preserve, resolve, same, variation } from './variants.mjs'

const plans = new WeakMap()
function nodeLimit() {
  fail(
    'nodes',
    'This change would exceed 512 scene objects. Reduce the copy count.',
    'После изменения в сцене будет больше 512 объектов. Уменьши число копий.',
  )
}
function missing(object) {
  fail(
    'reference',
    'Keep ' +
      object +
      '. Another object, local edit or external connection still needs it. Detach that copy or remove the connection first.',
    'Объект «' +
      object +
      '» нужен другой детали, местной правке или внешней связи. Сначала отвяжи эту копию или убери зависимость.',
  )
}
function channelsUsed(project) {
  const used = new Set(channelsIn(project.level))
  for (const copy of project.instances) for (const [, value] of copy.channels) used.add(value)
  return used
}
function free(used) {
  for (let i = 0; i < prefabLimits.channels; i++)
    if (!used.has(i)) {
      used.add(i)
      return i
    }
  fail(
    'channels',
    'All 16 channels are taken. Use shared channels or free a channel in the scene.',
    'Все 16 каналов заняты. Выбери общие каналы или освободи канал в сцене.',
  )
}
function wiring(template, mode, used, prior = []) {
  const keys = channelsIn(template)
  if (mode === 'shared') return keys.map(k => [k, k])
  if (Array.isArray(mode)) return links(mode, keys, channel)
  if (mode !== undefined && mode !== 'private') invalid()
  const map = new Map(prior)
  return keys.map(k => [k, map.has(k) ? map.get(k) : free(used)])
}
function connections(template, by, blocked, list = []) {
  if (!Array.isArray(list)) invalid()
  if (list.length !== template.ports.length) {
    const next = template.ports.find(p => !list.some(row => row?.[0] === p.key))
    if (next) targetFor(by, next, null, blocked)
    invalid()
  }
  const pairs = links(
    list,
    template.ports.map(p => p.key),
    identifier,
  )
  for (const [i, [, target]] of pairs.entries()) targetFor(by, template.ports[i], target, blocked)
  return pairs
}
function coordinate(value, fallback) {
  if (value === undefined) return fallback
  if (!Number.isFinite(value) || Math.abs(value) > 4096)
    fail(
      'position',
      'Choose a position or offset between −4,096 and 4,096.',
      'Выбери положение или сдвиг от −4096 до 4096.',
    )
  return value
}
function insertion(project, command) {
  const template = templateFor(project, command.template)
  const count = command.count ?? 1
  if (!Number.isInteger(count) || count < 1 || count > prefabLimits.copies)
    fail(
      'count',
      'Place 1 to 64 copies at a time.',
      'За один раз можно поставить от 1 до 64 копий.',
    )
  const level = project.level
  if (level.nodes.length + count * template.nodes.length > limit) nodeLimit()
  const by = idIndex(level),
    parent = command.parent ?? null
  if (
    parent !== null &&
    (!by.has(parent) || instanceFor(project, parent) || by.get(parent).kind === 'player')
  )
    fail(
      'parent',
      'Place the new copies outside existing components and the player.',
      'Выбери родителя вне других компонентов и героя.',
    )
  const used = channelsUsed(project),
    ids = new Set(by.keys())
  const targets = connections(template, by, new Set(), command.targets)
  const copies = []
  for (let i = 0; i < count; i++) {
    const point = { parent }
    for (const axis of ['x', 'y', 'z']) {
      const at = coordinate(command.at?.[axis], 0)
      const step = coordinate(command.step?.[axis], axis === 'x' ? 3 : 0)
      point[axis] = coordinate(at + i * step)
    }
    if (level.mode === '2d' && point.z !== 0)
      fail(
        'depth',
        'Use zero depth for a side-view placement.',
        'В боковом виде ставь копии на нулевой глубине.',
      )
    const parts = template.nodes.map(n => [n.id, fresh(ids, n.kind)])
    const root = parts[0][1]
    const channels = wiring(template, command.channels, used)
    const instance = { root, template: template.id, parts, channels, targets }
    const { nodes, actions } = resolve(template, instance, point)
    level.nodes.push(...nodes.values())
    level.actions.push(...actions)
    project.instances.push(instance)
    copies.push({
      root,
      name: nodes.get(root).name,
      kept: [],
      channels,
      targets,
      changes: [...nodes.values()].map(n => ({
        id: n.id,
        name: n.name,
        field: 'added',
        before: null,
        after: n.kind,
      })),
    })
  }
  return { template, copies, selection: copies[0].root, templateChanges: [] }
}

// Preserve the relative order of global events and unrelated sources.
// New rules follow the previous last rule for the same source. A source
// with no prior actions is appended in template order.
function replaceRules(level, desired, owned, keep, removed, notes, by) {
  const incoming = bySource(desired),
    current = bySource(level.actions)
  const result = [],
    assigned = new Map()
  for (const source of owned) {
    if (keep.has(source)) continue
    const before = current.get(source) ?? [],
      after = incoming.get(source) ?? []
    if (!same(before, after))
      notes.push({
        id: source,
        name: by.get(source)?.name ?? source,
        field: 'actions',
        before,
        after,
      })
    assigned.set(source, 0)
  }
  for (const action of level.actions) {
    const id = action.source
    if (!assigned.has(id)) {
      result.push(action)
      continue
    }
    const pending = incoming.get(id) ?? []
    const i = assigned.get(id)
    if (i < pending.length) result.push(pending[i])
    if (i + 1 === current.get(id).length) result.push(...pending.slice(i + 1))
    assigned.set(id, i + 1)
  }
  for (const a of desired) if (!current.has(a.source) && !keep.has(a.source)) result.push(a)
  for (const a of result) if (removed.has(a.target)) missing(by.get(a.target).name)
  level.actions = result
}

// An explicit binding edit must still move connected rules if another rule
// of the same source has an override. Keep the local rule list and change
// only its surviving references to those bindings. Ordinary publication
// never rewrites another copy's overridden rules.
function rewireRules(actions, desired, overrides, before, after) {
  function redirect(a, b) {
    const map = new Map(b)
    return new Map(a.map(([key, value]) => [value, map.get(key)]))
  }
  const targets = redirect(before.targets, after.targets)
  const channels = redirect(before.channels, after.channels)
  const result = desired.filter(rule => !overrides.has(rule.source))
  for (const a of actions) {
    if (!overrides.has(a.source)) continue
    result.push({
      ...a,
      target: targets.get(a.target) ?? a.target,
      value: a.do === 'open' ? (channels.get(a.value) ?? a.value) : a.value,
    })
  }
  return result
}
function refresh(project, from, to, instance, options = {}) {
  const { level } = project
  const by = idIndex(level)
  const { details, local, added, ruleOverrides, family } = variation(level, from, instance)
  const reset = !!options.reset,
    source = new Map(instance.parts)
  const ids = new Set(by.keys())
  const parts = to.nodes.map(n => {
    const prior = source.get(n.id)
    return [n.id, prior === undefined || (!prior && reset) ? fresh(ids, n.kind) : prior]
  })
  const remaining = new Set(parts.map(([, id]) => id))
  const removed = new Set(instance.parts.map(([, id]) => id).filter(id => id && !remaining.has(id)))
  if (reset) for (const id of added) removed.add(id)
  if (!reset)
    for (const id of removed) if (local.has(id) || ruleOverrides.has(id)) missing(by.get(id).name)
  const targetMap = new Map(instance.targets)
  const fallback = new Map(options.sharedTargets ?? [])
  const targets =
    options.targets ??
    to.ports.map(p => {
      const existing = targetMap.get(p.key) ?? fallback.get(p.key)
      if (!existing)
        fail(
          'new-target',
          'A new connection needs a target in every copy. Choose to share the source target or save a separate variant.',
          'Новая связь требует назначения в каждой копии. Выбери общий объект или сохрани отдельный вариант.',
        )
      return [p.key, existing]
    })
  const linked = {
    ...instance,
    parts,
    targets: connections(to, by, family, targets),
    channels:
      options.channels !== undefined
        ? wiring(to, options.channels, channelsUsed(project))
        : wiring(to, undefined, channelsUsed(project), instance.channels),
  }
  const resolved = resolve(to, linked, by.get(instance.root))
  const changes = []
  const modified = new Set(instance.parts.map(([, id]) => id).filter(Boolean))
  if (reset) for (const id of added) modified.add(id)
  for (const id of removed) {
    const old = by.get(id)
    changes.push({ id, name: old.name, field: 'removed', before: old.kind, after: null })
  }
  for (const [id, n] of resolved.nodes) {
    const old = by.get(id)
    if (old) {
      if (!reset && local.has(id)) preserve(n, old, local.get(id))
      if (id !== instance.root && n.parent === null) missing(n.name)
      changes.push(...differences(old, n))
    } else {
      if (n.parent === null) missing(n.name)
      changes.push({ id, name: n.name, field: 'added', before: null, after: n.kind })
    }
  }
  const nodes = level.nodes.filter(n => !removed.has(n.id)).map(n => resolved.nodes.get(n.id) ?? n)
  for (const [id, n] of resolved.nodes) if (!by.has(id)) nodes.push(n)
  if (nodes.length > limit) nodeLimit()
  for (const n of nodes) if (removed.has(n.parent)) missing(by.get(n.parent).name)
  for (const copy of project.instances)
    if (copy !== instance)
      for (const [, target] of copy.targets) if (removed.has(target)) missing(by.get(target).name)
  const desired = options.bind
    ? rewireRules(level.actions, resolved.actions, ruleOverrides, instance, linked)
    : resolved.actions
  replaceRules(
    level,
    desired,
    modified,
    reset || options.bind ? new Set() : ruleOverrides,
    removed,
    changes,
    by,
  )
  level.nodes = nodes
  project.instances[project.instances.indexOf(instance)] = linked
  return {
    root: instance.root,
    name: by.get(instance.root).name,
    changes,
    kept: reset ? [] : options.bind ? variation(level, to, linked).details : details,
    bindingsChanged:
      !same(instance.targets, linked.targets) || !same(instance.channels, linked.channels),
    channels: linked.channels,
    targets: linked.targets,
  }
}
function update(project, command) {
  const instance = requireInstance(project, command.root)
  const old = templateFor(project, instance.template)
  if (command.kind === 'revert' || command.kind === 'bind') {
    const options =
      command.kind === 'revert'
        ? { reset: true }
        : { bind: true, channels: command.channels, targets: command.targets }
    const result = refresh(project, old, old, instance, options)
    return { template: old, copies: [result], selection: instance.root, templateChanges: [] }
  }
  if (command.kind !== 'publish') invalid()
  const templateChanges = variation(project.level, old, instance).details
  if (!templateChanges.length)
    fail(
      'unchanged',
      'Edit a part of this copy first. Moving the root only changes its position.',
      'Сначала измени деталь этой копии. Перенос всей группы меняет только её положение.',
    )
  const next = describe(project, instance.root, instance)
  const copies = []
  // Earlier copies can reserve channels for later ones. Keep all existing
  // IDs, and check the whole proposal before any live scene is replaced.
  const before = project.instances.slice()
  project.instances[project.instances.indexOf(instance)] = next.instance
  for (const target of before)
    if (target !== instance && target.template === old.id) {
      copies.push(
        refresh(project, old, next.template, target, {
          sharedTargets: command.shareNewTargets === true ? next.instance.targets : undefined,
        }),
      )
    }
  project.templates[project.templates.indexOf(old)] = next.template
  return { template: next.template, copies, selection: instance.root, templateChanges }
}

function topology(level) {
  return ordered(level).map(n => n.id)
}
function makePreview(input, command) {
  if (!command || typeof command !== 'object') invalid()
  const project = readProject(input)
  const identity = JSON.stringify(project)
  const order = topology(project.level)
  const { template, copies, selection, templateChanges } =
    command.kind === 'place' ? insertion(project, command) : update(project, command)
  const next = readProject(project)
  if (JSON.stringify(next) === identity)
    fail('unchanged', 'All values already match.', 'Все значения уже совпадают.')
  const report = {
    kind: command.kind,
    template: template.id,
    version: template.version,
    selection,
    copies,
    templateChanges,
    changed: copies.filter(c => c.changes.length || c.bindingsChanged).length,
    kept: copies.reduce((n, c) => n + c.kept.length, 0),
    changedOrder: !same(order, topology(next.level)) && next.level.script !== defaultRules,
    level: readScene(next.level),
  }
  plans.set(report, { identity, next })
  return report
}
export function preview(input, command) {
  try {
    return makePreview(input, command)
  } catch (error) {
    if (error.ru) throw error
    fail(
      'scene',
      error.message,
      'Проверь размеры объектов, связи, число событий и пути движения. Для бокового вида нужен путь без движения по Z.',
    )
  }
}
export function apply(input, report) {
  const plan = plans.get(report)
  if (!plan || plan.identity !== JSON.stringify(readProject(input)))
    fail(
      'stale',
      'The scene changed. Review the update again.',
      'Сцена изменилась. Проверь обновление ещё раз.',
    )
  // Report data is detached. A mutated preview can never inject extra
  // actions, relink another copy or change the validated transaction.
  return readProject(plan.next)
}
export const place = (input, template, options = {}) =>
  apply(input, preview(input, { ...options, kind: 'place', template }))
export const publish = (input, root, options = {}) =>
  apply(input, preview(input, { ...options, kind: 'publish', root }))
export const revert = (input, root) => apply(input, preview(input, { kind: 'revert', root }))
export const bind = (input, root, options) =>
  apply(input, preview(input, { ...options, kind: 'bind', root }))
