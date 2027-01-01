import { readSounds } from '../audio/settings.mjs'
import { readAssets, assetLimits } from '../assets/index.mjs'

// A project is data plus Veyra sources. UI strings and filenames never
// participate in the generated program. Rebuild only the documented keys.
export const gameLimits = Object.freeze({
  modules: 16,
  source: 196608,
  parameters: 64,
  objects: 128,
  actions: 10,
  values: 60,
  graphics: 128,
  items: 8192,
  events: 64,
  messages: 128,
  commands: 36000,
  bytes: 1048576,
  budget: 300000,
})
const idPattern = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/
const unsafe = new Set(['constructor', 'prototype', '__proto__'])
const reserved = new Set(['tick', 'won', 'lost'])
const keys =
  /^(?:Key[A-Z]|Digit[0-9]|Space|Enter|ShiftLeft|ShiftRight|Arrow(?:Left|Right|Up|Down))$/
const kinds = ['disc', 'rect', 'kite', 'ring', 'line', 'sprite', 'text', 'polygon', 'path']
const finishes = ['flat', 'glass', 'enamel', 'metal', 'stone', 'glow']
const effects = ['burst', 'ring', 'spark', 'trail', 'pulse', 'label']
const surfaces = ['plain', 'paper', 'slate', 'water']
const touches = ['left', 'right', 'up', 'down', 'button', 'none']
export const numericKeys = [
  'x',
  'y',
  'x2',
  'y2',
  'width',
  'height',
  'radius',
  'angle',
  'alpha',
  'active',
  'tint',
  'value',
  'strokeWidth',
  'glow',
  'shadow',
]

function record(obj, name) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj))
    throw TypeError('Expected ' + name + '.')
  return obj
}
function list(input, max, name) {
  if (!Array.isArray(input) || input.length > max)
    throw RangeError('Use at most ' + max + ' ' + name + '.')
  return input
}
function text(value, name, max = 120) {
  if (typeof value !== 'string' || value.length > max || /[\x00-\x1f\x7f]/.test(value))
    throw TypeError('Use up to ' + max + ' printable characters for ' + name + '.')
  return value
}
function one(value, choices, name) {
  if (!choices.includes(value))
    throw TypeError('Choose ' + name + ' from ' + choices.join(', ') + '.')
  return value
}
function id(value, name = 'ID') {
  if (typeof value !== 'string' || !idPattern.test(value) || unsafe.has(value))
    throw TypeError(
      'Invalid ' +
        name +
        '. Use letters A–Z, digits and underscores, starting with a letter or underscore.',
    )
  return value
}
function color(value) {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))
    throw TypeError('Use a six-digit colour such as #102c38.')
  return value
}
function scalar(value, name, min = -1e8, max = 1e8) {
  if (!Number.isFinite(value) || value < min || value > max)
    throw RangeError(name + ' must be from ' + min + ' through ' + max + '.')
  return value
}
function integer(value, name, min = -2147483648, max = 2147483647) {
  if (!Number.isInteger(value)) throw TypeError(name + ' must be an integer.')
  return scalar(value, name, min, max)
}
function rows(input, name, read) {
  const seen = new Set()
  return Array.from(list(input ?? [], gameLimits[name], name), entry => {
    record(entry, 'an entry in ' + name)
    const key = id(entry.id, name + ' ID')
    if (seen.has(key)) throw TypeError('Duplicate ID ' + key + ' in ' + name + '.')
    seen.add(key)
    return { id: key, label: text(entry.label ?? key, key + ' label'), ...read(entry) }
  })
}
function parameter(p) {
  const type = one(p.type ?? 'real', ['int', 'real'], 'a parameter type')
  const check = type === 'int' ? integer : scalar
  const min = check(p.min, 'Minimum for ' + p.id)
  const max = check(p.max, 'Maximum for ' + p.id)
  if (min >= max) throw RangeError('Choose distinct minimum and maximum values for ' + p.id + '.')
  const step = check(
    p.step ?? (type === 'int' ? 1 : Math.min(0.1, max - min)),
    'Step for ' + p.id,
    type === 'int' ? 1 : 1e-8,
    max - min,
  )
  return { type, min, max, step, value: check(p.value, p.id, min, max) }
}
function object(o) {
  return {
    tag: integer(o.tag ?? 0, 'Object tag'),
    x: scalar(o.x, 'Object X'),
    y: scalar(o.y, 'Object Y'),
    width: scalar(o.width ?? 1, 'Object width', 0, 1e5),
    height: scalar(o.height ?? 1, 'Object height', 0, 1e5),
    radius: scalar(o.radius ?? 0, 'Object radius', 0, 1e5),
    angle: scalar(o.angle ?? 0, 'Object angle'),
    value: scalar(o.value ?? 0, 'Object value'),
  }
}
function action(a) {
  return {
    touch: one(a.touch ?? 'button', touches, 'a touch control'),
    keys: Array.from(list(a.keys ?? [], 8, 'keys per action'), key => {
      if (typeof key !== 'string' || !keys.test(key))
        throw TypeError('Use keyboard codes such as KeyA, ArrowLeft or Space.')
      return key
    }),
  }
}
function value(v) {
  if (reserved.has(v.id)) throw TypeError(v.id + ' is a built-in value. Choose a different ID.')
  if (v.hidden !== undefined && typeof v.hidden !== 'boolean')
    throw TypeError('Use true or false for hidden values.')
  return {
    read: id(v.read ?? v.id, 'state name'),
    digits: integer(v.digits ?? 0, 'Decimal places', 0, 8),
    unit: text(v.unit ?? '', 'unit', 32),
    ...(v.hidden ? { hidden: true } : {}),
    ...(v.axis === undefined
      ? {}
      : {
          axis: one(v.axis, ['x', 'y'], 'a trace axis'),
          trace: id(v.trace ?? 'main', 'trace name'),
        }),
  }
}
function reference(name) {
  if (typeof name !== 'string' || name.length > 127)
    throw TypeError('Expected a state or field name.')
  const names = name.split('.')
  if (names.length > 2) throw TypeError('Use a state name or a single field lane.')
  for (const key of names) id(key, 'state or field name')
  return name
}
function binding(input, key) {
  if (typeof input === 'number') {
    if (key === 'alpha') return scalar(input, key, 0, 1)
    if (key === 'glow') return scalar(input, key, 0, 96)
    if (key === 'shadow') return scalar(input, key, 0, 32)
    if (['width', 'height', 'radius', 'strokeWidth'].includes(key))
      return scalar(input, key, 0, 1e5)
    return scalar(input, key)
  }
  if (typeof input === 'string') return reference(input)
  record(input, 'a number or a binding for ' + key)
  return {
    read: reference(input.read),
    scale: scalar(input.scale ?? 1, 'Binding scale'),
    offset: scalar(input.offset ?? 0, 'Binding offset'),
  }
}
function graphic(g) {
  const kind = one(g.kind, kinds, 'a shape')
  const row = {
    kind,
    color: color(g.color ?? '#ffffff'),
    finish: one(g.finish ?? 'flat', finishes, 'a finish'),
  }
  for (const key of numericKeys) if (g[key] !== undefined) row[key] = binding(g[key], key)
  if (g.stroke !== undefined) row.stroke = color(g.stroke)
  if (g.field !== undefined) row.field = id(g.field, 'field name')
  if (g.limit !== undefined) row.limit = integer(g.limit, 'Field limit', 1, gameLimits.items)
  if (g.when !== undefined) {
    const test = record(g.when, 'a condition')
    row.when = {
      read: reference(test.read),
      equals: scalar(test.equals, 'Condition value', -2147483648, 2147483647),
    }
  }
  if (g.text !== undefined) row.text = text(g.text, 'shape text', 256)
  if (g.asset !== undefined) row.asset = text(g.asset, 'asset ID', 48)
  if (kind === 'sprite' && !row.asset)
    throw TypeError('Choose an embedded PNG for sprite ' + g.id + '.')
  if (g.palette !== undefined)
    row.palette = Array.from(list(g.palette, 256, 'palette colours'), color)
  if (kind === 'polygon') row.sides = integer(g.sides ?? 6, 'Polygon sides', 3, 12)
  if (kind === 'path') {
    const points = list(g.points, 128, 'path coordinates')
    if (points.length < 6 || points.length % 2)
      throw RangeError('Use 3 to 64 pairs of path coordinates.')
    row.points = Array.from(points, n => scalar(n, 'Path coordinate', -1, 1))
  }
  return row
}
function event(e) {
  return {
    effect: one(e.effect, effects, 'an effect'),
    color: color(e.color ?? '#ffffff'),
    duration: scalar(e.duration ?? 0.45, 'Effect duration', 0.01, 10),
    count: integer(e.count ?? 12, 'Particle count', 1, 128),
    ...(e.text === undefined ? {} : { text: text(e.text, 'effect text', 128) }),
  }
}
function outcome(o) {
  record(o, 'an outcome')
  const win = integer(o.win ?? 1, 'Winning result'),
    lose = integer(o.lose ?? 2, 'Losing result')
  if (win === lose) throw TypeError('Choose different results for a win and a loss.')
  return { read: id(o.read, 'result state'), win, lose }
}
function code(input) {
  let total = 0
  function source(value) {
    if (typeof value !== 'string' || (total += value.length) > gameLimits.source)
      throw RangeError('Use at most 196,608 Veyra source characters in all files together.')
    return value
  }
  const names = new Set(['bindings.vey', 'rules.vey', 'recording.vey'])
  const modules = Array.from(list(input.modules ?? [], gameLimits.modules, 'modules'), module => {
    const { name } = record(module, 'a Veyra source module')
    if (
      typeof name !== 'string' ||
      !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,63}\.vey$/.test(name) ||
      names.has(name.toLowerCase())
    )
      throw TypeError(
        'Use a distinct .vey filename without a path. The engine reserves bindings.vey, rules.vey and recording.vey.',
      )
    names.add(name.toLowerCase())
    return { name, source: source(module.source) }
  })
  return { modules, source: source(input.source) }
}
function grid(input) {
  const g = record(input, 'a snapping grid')
  return {
    size: scalar(g.size, 'Grid spacing', 0.01, 8192),
    x: scalar(g.x ?? 0, 'Grid X', -8192, 8192),
    y: scalar(g.y ?? 0, 'Grid Y', -8192, 8192),
  }
}
export function readGame(input) {
  if (typeof input === 'string') {
    if (input.length > assetLimits.sceneBytes) throw RangeError('Keep game files under 6 MiB.')
    input = JSON.parse(input)
  }
  if (input?.format !== 'veyra.game.1')
    throw TypeError('Expected a Veyra project with format veyra.game.1.')
  const graphics = rows(input.graphics, 'graphics', graphic)
  const events = rows(input.events, 'events', event)
  const assets = readAssets(input.assets, graphics)
  if (assets.some(asset => asset.kind !== 'png'))
    throw TypeError('Use PNG sprites on a two-dimensional game canvas.')
  return {
    format: 'veyra.game.1',
    name: text(input.name ?? 'Untitled', 'project name'),
    goal: text(input.goal ?? '', 'goal', 512),
    instructions: text(input.instructions ?? '', 'instructions', 1024),
    width: integer(input.width, 'World width', 1, 8192),
    height: integer(input.height, 'World height', 1, 8192),
    hz: integer(input.hz ?? 120, 'Ticks per second', 1, 240),
    ...(input.grid === undefined ? {} : { grid: grid(input.grid) }),
    portrait: one(input.portrait ?? 'fit', ['fit', 'rotate'], 'a portrait layout'),
    surface: one(input.surface ?? 'plain', surfaces, 'a surface'),
    background: color(input.background ?? '#102c38'),
    entry: {
      start: id(input.entry?.start ?? 'start', 'start function'),
      advance: id(input.entry?.advance ?? 'advance', 'step function'),
    },
    ...code(input),
    parameters: rows(input.parameters, 'parameters', parameter),
    objects: rows(input.objects, 'objects', object),
    actions: rows(input.actions, 'actions', action),
    values: rows(input.values, 'values', value),
    ...(input.outcome == null ? {} : { outcome: outcome(input.outcome) }),
    graphics,
    events,
    ...(input.sounds === undefined
      ? {}
      : {
          sounds: readSounds(
            input.sounds,
            events.map(e => e.id),
            input.width / 2,
          ),
        }),
    assets,
  }
}

// The low ten bits are independent actions. The high twenty describe the
// normalised world point, so recordings work at every canvas resolution.
export function encodeInput(project, { actions = [], pointer } = {}) {
  let command = 0
  for (const name of actions) {
    const index = project.actions.findIndex(a => a.id === name)
    if (index < 0 || index >= 10) throw TypeError('Unknown action ' + String(name) + '.')
    command |= 1 << index
  }
  if (pointer) {
    const x = Math.round(1023 * scalar(pointer.x, 'Normalised X', 0, 1))
    const y = Math.round(1023 * scalar(pointer.y, 'Normalised Y', 0, 1))
    command |= 1024 | (pointer.down ? 2048 : 0) | (x << 12) | (y << 22)
  }
  return command
}
