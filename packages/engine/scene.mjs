import { events, ordered, playerSize } from './stage-layout.mjs'
import { readSounds } from './audio/settings.mjs'
import { visuals } from './appearance.mjs'
import { assetLimits, readAssets, visualFields } from './assets/index.mjs'
import { readTrack, trackAxes, motionSource, stepRate } from './motion.mjs'
import { bases, hasDepthTransform, readTransform, transformSource } from './transforms.mjs'
export { hasDepthTransform, localVector, worldVector } from './transforms.mjs'
import { stageData } from './stage-data.mjs'
import { stage, rules } from './gen/source.mjs'
import { recordedProgram, recordingNames, recordingBuffer } from './play/recording.mjs'
import { objectBindings } from './play/references.mjs'
export { objectRef, objectRefId } from './play/references.mjs'

export const types = Object.freeze([
  'group',
  'player',
  'floor',
  'light',
  'portal',
  'hazard',
  'pad',
  'flag',
  'switch',
  'door',
  'tree',
  'grass',
  'wall',
  'decor',
])
export { events, ordered }
export const controls = Object.freeze({ left: 1, right: 2, up: 4, down: 8, jump: 16 })
export const defaultRules = rules
export { stepRate }
export const schema = 'veyra.scene.1'
export const limit = 4096
// Up to this size a scene is spelled out as one call for each object. That
// text decides the bytes of existing exports, so it stays as it was.
const spelledOut = 512
// Memory ceiling for the simulation of a scene.
export const sceneMemory = level => (level.nodes.length > spelledOut ? 4 : 1) * 1048576

// Width, height, depth and tint. The player dimensions match stage.vey.
const defaults = {
  group: [1, 1, 1, '#76827c'],
  player: [...playerSize, '#eb582b'],
  floor: [4, 1, 3, '#85af75'],
  light: [0.56, 1, 0.56, '#ffb62e'],
  portal: [1.55, 2.2, 1.15, '#2e6a76'],
  hazard: [1.7, 0.45, 1.2, '#de5750'],
  pad: [1.6, 0.18, 1.25, '#fe8c4c'],
  flag: [1, 1.45, 1, '#fc6953'],
  switch: [1.25, 0.25, 1.2, '#75e0bd'],
  door: [0.4, 2.65, 3, '#567483'],
  tree: [1.9, 3.8, 1.9, '#409567'],
  grass: [0.8, 0.56, 0.8, '#5e8f5e'],
  wall: [1.1, 1.9, 1.7, '#c8af85'],
  decor: [0.8, 1.2, 0.8, '#c18857'],
}
const motion = ['none', 'x', 'y', 'z']
const allowedId = /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/
const palette = /^#[0-9a-f]{6}$/i
function string(text, name, max = 64) {
  if (typeof text !== 'string' || !text.trim() || text.length > max || /[\0-\x1f\u007f]/.test(text))
    throw TypeError('Expected ' + name + ' to contain 1 to ' + max + ' printable characters.')
  return text
}
function finite(n, name, min, max) {
  if (!Number.isFinite(n) || n < min || n > max)
    throw RangeError(name + ' must be between ' + min + ' and ' + max + '.')
  return n
}
function one(value, types, label) {
  if (!types.includes(value))
    throw TypeError('Unknown ' + label + '. Choose one of ' + types.join(', ') + '.')
  return value
}
function int(n, name, min, max) {
  if (!Number.isInteger(n)) throw TypeError(name + ' must be an integer.')
  return finite(n, name, min, max)
}
function identifier(id) {
  if (typeof id !== 'string' || !allowedId.test(id))
    throw TypeError(
      'Use short letters, numbers, underscores and dashes for a node ID. Start with a letter.',
    )
  return id
}
export function node(kind, data = {}) {
  one(kind, types, 'node type')
  const [w, h, d, tint] = defaults[kind]
  const id = identifier(data.id ?? kind)
  const num = (key, fallback, min, max) => finite(data[key] ?? fallback, id + '.' + key, min, max)
  const color = data.color ?? tint
  if (typeof color !== 'string' || !palette.test(color))
    throw TypeError('Invalid colour for ' + id + '.')
  const transform = data.transform === undefined ? undefined : readTransform(data.transform, id)
  if (transform && kind === 'player')
    throw Error('Transform the player spawn by placing it in a group. The player stays upright.')
  const track = data.track == null ? undefined : readTrack(data.track)
  if (track && (kind === 'player' || (data.axis && data.axis !== 'none')))
    throw Error('Use a path on scenery without a separate motion axis.')
  return {
    ...(track ? { track } : {}),
    ...(transform ? { transform } : {}),
    ...visualFields(kind, data, identifier),
    id,
    kind,
    name: string(data.name ?? kind[0].toUpperCase() + kind.slice(1), id + ' label'),
    parent: data.parent == null ? null : identifier(data.parent),
    color,
    x: num('x', 0, -4096, 4096),
    y: num('y', 0, -4096, 4096),
    z: num('z', 0, -4096, 4096),
    width: kind === 'player' ? w : num('width', w, 0.05, 160),
    height: kind === 'player' ? h : num('height', h, 0.05, 160),
    depth: kind === 'player' ? d : num('depth', d, 0.05, 160),
    axis: one(data.axis ?? 'none', motion, 'motion axis'),
    travel: num('travel', 1.8, 0, 48),
    duration: num('duration', 4, 0.5, 180),
    phase: num('phase', 0, 0, 1),
    force: num('force', 13.5, 1, 40),
    channel: int(data.channel ?? 0, 'Channel', 0, 15),
  }
}
function checkAction(action, by) {
  if (!action || typeof action !== 'object') throw TypeError('Expected an event rule.')
  const op = one(
    action.do,
    ['award', 'open', 'launch', 'speed', 'gravity', 'enable', 'disable'],
    'action',
  )
  const target = action.target == null ? null : identifier(action.target)
  const source = action.source == null ? null : identifier(action.source)
  if ((source && !by.has(source)) || (target && !by.has(target)))
    throw Error('An event rule points at a missing object.')
  if (
    (op === 'enable' || op === 'disable') &&
    (!target || !['door', 'hazard', 'wall', 'floor', 'pad'].includes(by.get(target).kind))
  )
    throw Error('Choose a solid, hazard or spring as the action target.')
  const value =
    op === 'open'
      ? int(action.value ?? 0, 'Channel', 0, 15)
      : op === 'award'
        ? int(action.value ?? 50, 'Award', -10000, 10000)
        : finite(action.value ?? 12, 'Rule value', 0, 60)
  return { when: one(action.when, events.slice(1), 'event'), source, do: op, target, value }
}
// Rebuild fresh plain objects from the documented fields only. An imported
// file never provides HTML, image URLs, module paths or executable JS.
export function readScene(input) {
  if (typeof input === 'string') {
    if (input.length > assetLimits.sceneBytes) throw RangeError('Keep scene files under 6 MiB.')
    input = JSON.parse(input)
  }
  if (!input || typeof input !== 'object' || input.format !== schema)
    throw TypeError('Expected a Veyra scene with format ' + schema + '.')
  if (!Array.isArray(input.nodes) || input.nodes.length < 1 || input.nodes.length > limit)
    throw RangeError('Use 1 to ' + limit + ' nodes.')
  const mode = one(input.mode ?? '3d', ['2d', '3d'], 'mode')
  const projected = input.projection === 'xy'
  if (input.projection !== undefined && (!projected || mode !== '2d'))
    throw TypeError('Use the XY projection only with a 2D view.')
  const nodes = input.nodes.map(o => node(o?.kind, o))
  const by = new Map(nodes.map(n => [n.id, n]))
  if (by.size !== nodes.length) throw Error('Each node needs its own ID.')
  if (nodes.filter(n => n.kind === 'player').length !== 1)
    throw Error('Add exactly one player to the scene.')
  let samples = 0
  for (const n of nodes) {
    if (n.track) {
      const axes = trackAxes(n.track)
      samples += axes.length * n.track.keys.length
      if (samples > 4096) throw RangeError('Keep all scene motion curves within 4,096 keys.')
      if (mode === '2d' && !projected && axes.includes('z'))
        throw Error('A side view has no Z path.')
    }
    if (mode === '2d' && !projected && hasDepthTransform(n))
      throw Error('In a side view rotate about Z only.')
    if (mode === '2d' && !projected && n.axis === 'z') throw Error('A side view has no Z motion.')
    const path = new Set()
    let item = n
    while (item.parent) {
      if (!by.has(item.parent)) throw Error('Missing parent for ' + item.name + '.')
      if (path.has(item.id)) throw Error('A node cannot be an ancestor of itself.')
      if (path.size >= 16) throw Error('Use at most 16 parent levels.')
      path.add(item.id)
      item = by.get(item.parent)
      if (item.kind === 'player') throw Error('Use a group or scenery node as the parent.')
    }
  }
  if (nodes.some(n => n.transform)) {
    const sorted = ordered({ nodes })
    bases(sorted, false)
    if (mode === '2d') bases(sorted, true)
  }
  const assets = readAssets(input.assets, nodes)
  const script = input.script ?? rules
  if (typeof script !== 'string' || script.length > 32768)
    throw RangeError('The game script must be plain Veyra up to 32,768 characters.')
  const actions = input.actions ?? []
  if (!Array.isArray(actions) || actions.length > 128)
    throw RangeError('Use at most 128 event rules.')
  return {
    format: schema,
    name: string(input.name ?? 'Untitled', 'scene name'),
    mode,
    ...(projected ? { projection: 'xy' } : {}),
    theme: one(input.theme ?? 'morning', ['morning', 'dusk', 'midnight'], 'theme'),
    speed: finite(input.speed ?? 5.4, 'Speed', 0.25, 36),
    gravity: finite(input.gravity ?? 22, 'Gravity', 1, 80),
    jump: finite(input.jump ?? 8.8, 'Jump speed', 1, 40),
    fall: finite(input.fall ?? -6, 'Reset height', -4096, 4096),
    camera: finite(input.camera ?? 17, 'Camera', 4, 160),
    nodes,
    actions: actions.map(a => checkAction(a, by)),
    ...(input.sounds === undefined ? {} : { sounds: readSounds(input.sounds, events) }),
    script,
    ...(assets.length ? { assets } : {}),
    ...visuals(input, mode),
  }
}
export const scene = options => readScene({ format: schema, ...options })
// Authoring data stays three-dimensional. An explicit projection tells a
// reader to retain the Z curves in the document and omit them at compile
// time. A malformed ordinary side-view scene still fails validation.
export function hasDepthMotion(n) {
  return n.axis === 'z' || !!n.track?.keys.some(key => key.z !== 0)
}
export function withStageView(input, mode) {
  const level = readScene(input)
  level.mode = one(mode, ['2d', '3d'], 'mode')
  if (mode === '2d' && level.nodes.some(n => hasDepthMotion(n) || hasDepthTransform(n)))
    level.projection = 'xy'
  else delete level.projection
  // Removing a tilt can line up two large scale factors that were on
  // different axes in 3D. Never return a projection the reader rejects.
  if (mode === '2d' && level.nodes.some(hasDepthTransform)) bases(ordered(level), true)
  return level
}
function projectMotion(nodes) {
  // sceneSources owns a validated copy, never the editable level. Suppress
  // hidden curves before deciding whether a node or its children can move.
  for (const n of nodes) {
    if (n.axis === 'z') n.axis = 'none'
    if (n.track) for (const key of n.track.keys) key.z = 0
  }
}
// The same ordered world bases feed the Veyra simulation, browser and
// native renderers. An absent key represents an identity matrix.
export function worldBases(level) {
  return bases(ordered(level), level.mode === '2d')
}
// Decimal source literals always carry an explicit point for real arithmetic.
const r = x => {
  const text = String(x)
  return /[.eE]/.test(text) ? text : text + '.0'
}
export function actionSource(level) {
  const ids = new Map(ordered(level).map((obj, i) => [obj.id, i]))
  const lines = ['fn visualEvent(event: int, object: int) {']
  for (const rule of level.actions) {
    const value = rule.value
    const code = {
      award: 'score += ' + value,
      open: 'open(' + value + ')',
      launch: 'vy = ' + r(value),
      speed: 'speed = ' + r(value),
      gravity: 'gravity = ' + r(value),
      enable: 'item[' + ids.get(rule.target) + '].enabled = true',
      disable: 'item[' + ids.get(rule.target) + '].enabled = false',
    }[rule.do]
    lines.push(
      '    if event == ' +
        rule.when +
        (rule.source ? ' && object == ' + ids.get(rule.source) : '') +
        ' {',
      '        ' + code,
      '    }',
    )
  }
  lines.push('}')
  return lines.join('\n')
}
export function sceneSources(input) {
  const level = readScene(input)
  const nodes = ordered(level),
    ids = new Map(),
    moving = new Set()
  if (level.projection === 'xy') projectMotion(nodes)
  const script = { name: 'rules.vey', source: level.script }
  const capacity = Math.max(16, 2 ** Math.ceil(Math.log2(nodes.length)))
  const lines = [
    'fn buildLevel() {',
    '    sideView = ' + (level.mode === '2d'),
    '    gravity = ' + r(level.gravity),
    '    speed = ' + r(level.speed),
    '    jumpSpeed = ' + r(level.jump),
    '    fallLimit = ' + r(level.fall),
  ]
  const rows = nodes.map((n, i) => {
    const path = n.track && trackAxes(n.track).length > 0
    if (path || n.axis !== 'none' || moving.has(n.parent)) moving.add(n.id)
    ids.set(n.id, i)
    return {
      kind: types.indexOf(n.kind),
      parent: ids.get(n.parent) ?? -1,
      channel: n.channel,
      axis: path ? 4 : motion.indexOf(n.axis),
      moving: moving.has(n.id),
    }
  })
  const flat = level.mode === '2d'
  const table = nodes.length > spelledOut ? stageData(nodes, rows, flat) : null
  // Emit the same single-precision coefficients across browser exports
  // and a later Node rebuild, even if host trig differs in its last bit.
  const affine = table ?? transformSource(nodes, flat, v => r(Math.fround(v)))
  const framed = table ? table.framed : affine.lines.size > 0
  if (table) lines.push(...table.lines)
  else
    for (const [i, n] of nodes.entries()) {
      const row = rows[i]
      const coords = [n.x, n.y, flat ? 0 : n.z, n.width, n.height, n.depth].map(r)
      lines.push(
        '    // ' + n.id,
        ...(affine.lines.get(i) ?? []),
        '    place(' + [n.kind.toUpperCase(), row.parent, row.channel].join(', ') + ',',
        '          ' + coords.join(', ') + ',',
        '          ' +
          [row.axis, r(n.travel), r(n.duration), r(n.phase), row.moving].join(', ') +
          ')',
      )
      if (n.kind === 'pad') lines.push('    item[' + i + '].force = ' + r(n.force))
    }
  lines.push('}')
  return [
    {
      name: 'stage.vey',
      source: stage
        .replace('const CAPACITY = 128', 'const CAPACITY = ' + capacity)
        .replace('const HAS_BASIS = false', 'const HAS_BASIS = ' + framed)
        .replace('const FRAME_COUNT = 1', 'const FRAME_COUNT = ' + (framed ? capacity : 1))
        .replace('const PLANE_COUNT = 1', 'const PLANE_COUNT = ' + Math.max(1, affine.count)),
    },
    {
      name: 'level.vey',
      source:
        objectBindings(nodes, [script]) +
        (table?.source ?? '') +
        lines.join('\n') +
        '\n\n' +
        actionSource(level) +
        '\n\n' +
        motionSource(nodes),
    },
    script,
  ]
}
export function commandList(inputs, max = 36000) {
  if (!inputs || !Number.isSafeInteger(inputs.length) || inputs.length < 0 || inputs.length > max)
    throw RangeError('Expected at most ' + max + ' input ticks.')
  const actions = []
  for (let i = 0; i < inputs.length;) {
    const mask = int(inputs[i], 'Buttons', 0, 31)
    let end = i + 1
    while (end < inputs.length && inputs[end] === mask) end++
    actions.push([mask, end - i])
    i = end
  }
  return actions
}
export function expandInputs(pairs) {
  if (!Array.isArray(pairs) || pairs.length > 36000) throw RangeError('Invalid command list.')
  let n = 0
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2) throw RangeError('Invalid command pair.')
    int(pair[0], 'Buttons', 0, 31)
    n += int(pair[1], 'Ticks', 1, 36000)
    if (n > 36000) throw RangeError('Record at most five minutes.')
  }
  const inputs = new Uint8Array(n)
  let i = 0
  for (const [code, count] of pairs) {
    inputs.fill(code, i, i + count)
    i += count
  }
  return inputs
}
export function regression(inputs, state) {
  return regressionSource(inputs, state, 'main', recordingNames([]))
}
function regressionSource(inputs, state, entry, names) {
  const commands = commandList(inputs)
  const head = []
  const program = ['pub fn ' + entry + '() -> int {', '    start()']
  if (commands.length <= 24) {
    for (const [code, ticks] of commands) program.push('    hold(' + code + ', ' + ticks + ')')
  } else {
    const take = recordingBuffer(names, commands, true)
    head.push(take.source, '')
    program.push('    ' + take.name + '()')
  }
  program.push('    return score', '}')
  if (state) {
    const title = names.title('recorded playthrough')
    program.push('', 'test "' + title + '" {', '    ' + entry + '()')
    for (const key of ['tick', 'score', 'lights', 'jumps', 'falls', 'won']) {
      const value = key === 'won' ? !!state[key] : int(state[key], key, -2147483648, 2147483647)
      program.push('    assert ' + key + ' == ' + value)
    }
    for (const key of ['playerX', 'playerY', 'playerZ'])
      program.push(
        '    assert abs(' + key + ' - ' + r(finite(state[key], key, -1e8, 1e8)) + ') < 0.001',
      )
    program.push('}')
  }
  return head.concat(program).join('\n') + '\n'
}
export function standaloneProgram(input, inputs = [], state) {
  const modules = sceneSources(input)
  const names = recordingNames(modules)
  const entry = names.main ? 'main' : names.take('stageRecording')
  const source = modules
    .map(f => f.source.trim())
    .concat(regressionSource(inputs, state, entry, names))
    .join('\n\n')
  return recordedProgram(source, entry, inputs.length || state ? 'playthrough.vey' : 'game.vey')
}
export function standalone(input, inputs = [], state) {
  return standaloneProgram(input, inputs, state).source
}
