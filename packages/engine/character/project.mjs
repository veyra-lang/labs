import { readScene, scene, node, ordered } from '../scene.mjs'
import { sampleScene } from '../templates.mjs'
import { startingRules } from './source.mjs'

// Tuning values are in metres, seconds and degrees. The controller converts
// degrees only at the API boundary, and uses radians internally.
export const knobs = Object.freeze({
  height: [0.92, 1.92, 0.01, 1.36],
  radius: [0.17, 0.42, 0.005, 0.285],
  low: [0.56, 1.26, 0.01, 0.81],
  step: [0, 0.54, 0.01, 0.31],
  speed: [0.25, 36, 0.05, 4.62],
  run: [1, 2.1, 0.01, 1.49],
  jump: [1, 40, 0.05, 7.24],
  gravity: [1, 80, 0.1, 19.2],
  acceleration: [3, 125, 0.5, 24],
  brake: [3, 125, 0.5, 29],
  cruise: [2, 15, 0.05, 6.83],
  sink: [0.38, 5, 0.01, 1.59],
  crosswind: [-9, 9, 0.05, 0],
  yaw: [-180, 180, 1, 0],
  pitch: [-19, 68, 1, 14],
  distance: [0.9, 11, 0.05, 4.57],
  padding: [0.06, 0.36, 0.005, 0.174],
  spring: [1.5, 26, 0.1, 8.5],
  fov: [34, 83, 1, 54],
})
export const defaultOptions = Object.freeze({
  ...Object.fromEntries(Object.entries(knobs).map(([k, v]) => [k, v[3]])),
  avoid: true,
})
export const defaultLook = Object.freeze({
  coat: '#0a777e',
  scarf: '#f15430',
  cap: '#ffbc3d',
  skin: '#bd7855',
  hair: '#462639',
  boots: '#4a3543',
  wing: '#fff0bc',
  style: 0,
})

export const palettes = Object.freeze([
  defaultLook,
  {
    coat: '#d55239',
    cap: '#163d5a',
    scarf: '#fff5cc',
    skin: '#79503c',
    hair: '#281623',
    boots: '#542d30',
    wing: '#fff0b0',
    style: 1,
  },
  {
    coat: '#7454b5',
    cap: '#96ded0',
    scarf: '#ff9d39',
    skin: '#e6ab7b',
    hair: '#76302b',
    boots: '#45376e',
    wing: '#c7fff2',
    style: 2,
  },
  {
    coat: '#9ac545',
    cap: '#e84f66',
    scarf: '#fefdc4',
    skin: '#885032',
    hair: '#372741',
    boots: '#3d4259',
    wing: '#ffe66f',
    style: 0,
  },
])
export const characterFormat = 'veyra.character.1'
export const poses = Object.freeze(['idle', 'walk', 'run', 'rise', 'fall', 'glide', 'land', 'low'])
export const skins = Object.freeze([
  'plain',
  'meadow',
  'deck',
  'ramp',
  'lodge',
  'mail',
  'cable',
  'beam',
  'arch',
  'post',
  'ring',
  'dawn',
  'wood',
  'kite',
  'cap',
  'bell',
  'tower',
])
export const characterOptions = (input = {}) => {
  const result = {}
  for (const [key, [min, max, , fallback]] of Object.entries(knobs)) {
    const value = input[key] ?? fallback
    if (!Number.isFinite(value) || value < min || value > max)
      throw RangeError('Check ' + key + ' (' + min + '–' + max + ')')
    result[key] = value
  }
  if (input.avoid != null && typeof input.avoid !== 'boolean')
    throw TypeError('Expected avoid to be true or false')
  result.avoid = input.avoid ?? true
  result.radius = Math.min(result.radius, result.height * 0.39)
  result.low = Math.max(2 * result.radius + 0.02, Math.min(result.low, result.height))
  return result
}
function appearance(input = {}) {
  const output = {}
  for (const [key, base] of Object.entries(defaultLook)) {
    const value = input[key] ?? base
    if (key === 'style') {
      if (!Number.isInteger(value) || value < 0 || value > 2) throw RangeError('Choose a hat style')
    } else if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))
      throw TypeError('Expected a six-digit colour')
    output[key] = value
  }
  return output
}
const kinds = [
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
]
function readExtras(source, nodes) {
  const decorations = {}
  if (!source) return decorations
  if (typeof source !== 'object' || Array.isArray(source))
    throw TypeError('Expected an object keyed by scenery IDs')
  const known = new Map(nodes.map(n => [n.id, n]))
  for (const [id, raw] of Object.entries(source)) {
    const item = known.get(id)
    if (!item || !raw || typeof raw !== 'object') throw TypeError('Unknown scenery')
    const skin = raw.skin ?? 'plain'
    if (!skins.includes(skin)) throw TypeError('Unknown scenery model')
    const a = raw.riseX ?? 0,
      b = raw.riseZ ?? 0
    if (
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      Math.abs(a) > item.width ||
      Math.abs(b) > item.depth ||
      (item.kind !== 'floor' && (a || b))
    )
      throw RangeError('The rise exceeds the size of this floor')
    decorations[id] = { skin, riseX: a, riseZ: b }
  }
  return decorations
}
/** A scene stays a valid Studio document. Only layout data crosses into the motor. */
export function readCharacter(input) {
  if (typeof input === 'string') {
    if (input.length > 7 * 1024 * 1024) throw RangeError('The project exceeds seven MiB')
    input = JSON.parse(input)
  }
  if (!input || typeof input !== 'object')
    throw TypeError('Expected a Studio scene or character project')
  const fromStage = input.format === 'veyra.scene.1'
  if (!fromStage && input.format !== characterFormat)
    throw TypeError('Choose a Veyra 3D scene or Kite Post project')
  const level = readScene(fromStage ? input : input.scene)
  if (level.mode !== '3d') throw TypeError('Choose a 3D scene')
  // POST_ITEMS in world.vey
  if (level.nodes.length > 512) throw RangeError('Use at most 512 scene nodes')
  if (level.nodes.some(n => n.transform))
    throw TypeError(
      'Use the Stage controller for node rotation and scale. The character motor requires axis-aligned scenery.',
    )
  if (level.nodes.reduce((n, item) => n + (item.track?.keys.length ?? 0), 0) > 4096)
    throw RangeError('Use at most 4096 animation keys')
  const extras = readExtras(fromStage ? null : input.extras, level.nodes)
  const program = fromStage ? startingRules : (input.program ?? startingRules)
  if (typeof program !== 'string' || program.length > 6000 || program.includes('\0'))
    throw TypeError('Use up to 6000 characters for controls')
  const controls = fromStage
    ? {
        speed: level.speed,
        jump: level.jump,
        gravity: level.gravity,
        height: 1.07,
        radius: 0.29,
        low: 0.71,
        yaw: level.shot?.yaw ?? 0,
      }
    : input.controls
  const options = characterOptions(controls)
  return {
    format: characterFormat,
    scene: level,
    extras,
    controls: options,
    look: appearance(fromStage ? {} : input.look),
    program,
  }
}
export function toStudio(input) {
  const { scene: level, controls } = readCharacter(input)
  level.speed = controls.speed
  level.jump = controls.jump
  level.gravity = controls.gravity
  return readScene(level)
}
export function characterNodes(input) {
  const { scene: level, extras } = input
  const list = ordered(level),
    ids = new Map(list.map((n, i) => [n.id, i]))
  return list.map((item, i) => ({
    ...item,
    source: level.nodes.findIndex(n => n.id === item.id),
    kindId: kinds.indexOf(item.kind),
    parentId: ids.get(item.parent) ?? -1,
    ...(Object.hasOwn(extras, item.id) ? extras[item.id] : { skin: 'plain', riseX: 0, riseZ: 0 }),
  }))
}
function workshop(name, theme = 'morning') {
  const nodes = [],
    extras = {}
  function add(kind, id, x, y, z, width, height, depth, color, skin = 'plain', data = {}) {
    const { riseX = 0, riseZ = 0, ...other } = data
    const n = node(kind, { id, x, y, z, width, height, depth, color, ...other })
    nodes.push(n)
    if (skin !== 'plain' || riseX || riseZ) extras[id] = { skin, riseX, riseZ }
    return n
  }
  function finish(controls = {}) {
    const o = characterOptions(controls)
    const level = scene({
      name,
      theme,
      mode: '3d',
      fall: -7,
      speed: o.speed,
      jump: o.jump,
      gravity: o.gravity,
      nodes,
    })
    return readCharacter({
      format: characterFormat,
      scene: level,
      extras,
      controls: o,
      look: defaultLook,
    })
  }
  return { add, finish }
}
function mountain() {
  const { add, finish } = workshop('Kite Post')
  const green = '#86ba61',
    cedar = '#b96337',
    ivory = '#ffde9a',
    scarlet = '#de4837',
    aqua = '#127b84'
  add('player', 'pilot', 0, 0, 7.36)
  add('floor', 'postyard', 0, 0, 4.2, 13.6, 4.2, 13.6, green, 'meadow')
  add('floor', 'launch', 0, 2.24, -10.3, 9, 4.2, 5.8, '#92bf62', 'meadow')
  add('floor', 'slope', 0, 1.12, -5, 4.4, 0.46, 4.8, cedar, 'ramp', { riseZ: -2.24 })
  add('floor', 'summit', 0, 1.47, -25.72, 14.4, 6.1, 11.44, '#a4bf5d', 'meadow')
  add('floor', 'lift', -3.13, 2.51, -16.78, 2.18, 0.4, 2.38, aqua, 'cable', {
    axis: 'z',
    travel: 3.26,
    duration: 7.6,
    phase: 0.18,
  })
  add('wall', 'postoffice', -4.39, 0, 3.8, 3.76, 3.08, 4.51, ivory, 'lodge')
  add('wall', 'storehouse', 4.48, 0, 1.48, 3.64, 2.59, 3.8, scarlet, 'lodge')
  add('wall', 'left', -1.83, 0, 0.62, 0.48, 2.62, 0.54, cedar, 'post')
  add('wall', 'right', 1.83, 0, 0.62, 0.48, 2.62, 0.54, cedar, 'post')
  add('wall', 'gate', 0, 1.04, 0.62, 3.45, 0.64, 0.48, '#185969', 'arch')
  add('decor', 'canopy', 0, 2.29, 0.62, 4.32, 0.37, 0.91, scarlet, 'cap')
  add('light', 'letterA', 0, 0.33, 4.07, 0.82, 0.96, 0.8, ivory, 'mail')
  add('light', 'letterB', 0, 2.58, -9.62, 0.82, 0.96, 0.8, ivory, 'mail')
  add('light', 'letterC', 0, 1.8, -22.95, 0.82, 0.96, 0.8, ivory, 'mail')
  add('flag', 'save', 0, 2.24, -8.6, 3.94, 1.25, 1.17, '#40b19b', 'dawn')
  add('pad', 'launchpad', 0, 2.24, -12.18, 2.79, 0.16, 1.28, '#ef7636', 'deck', { force: 8.6 })
  add('decor', 'airstream', 0, 3.82, -16.86, 5.4, 3.05, 0.17, '#ffd85a', 'ring')
  add('decor', 'liftA', -3.16, 2.24, -12.51, 2.9, 3.5, 0.4, aqua, 'tower')
  add('decor', 'liftB', -3.16, 1.47, -20.56, 2.9, 4.27, 0.4, aqua, 'tower')
  add('wall', 'observatory', -4.28, 1.47, -26.25, 4.07, 3.55, 3.89, '#ffb348', 'lodge')
  add('wall', 'station', 4, 1.47, -25.54, 3.47, 2.51, 4.28, '#fce5b5', 'lodge')
  add('portal', 'address', 0, 1.47, -28.3, 2.68, 2.66, 1.45, '#f04c39', 'bell')
  add('decor', 'kite', 4.16, 2.24, -10.41, 1.02, 3.6, 0.64, '#df5f40', 'kite')
  for (const [j, [x, y, z, h]] of [
    [-5.7, 0, 8.85, 4.86],
    [-4.36, 0, -0.96, 5.53],
    [5.3, 0, 6.5, 4.31],
    [5.76, 0, 8.72, 3.2],
    [3.47, 0, 7.14, 2.61],
    [-3.79, 0, 8.9, 2.68],
    [4.83, 0, -1.7, 3.43],
    [-5.66, 0, -1.39, 3.6],
    [-3.83, 2.24, -8.21, 3.49],
    [3.64, 2.24, -8.65, 4.22],
    [2.94, 2.24, -11.91, 2.57],
    [5.66, 1.47, -22.88, 5.12],
    [-5.7, 1.47, -23.46, 3.01],
    [-3.05, 1.47, -29.46, 4.08],
    [-5.75, 1.47, -30.16, 5.62],
    [4.87, 1.47, -29.4, 4.76],
    [2.76, 1.47, -30.12, 3.57],
  ].entries())
    add('tree', 'fir' + j, x, y, z, h * 0.46, h, h * 0.46, ['#317667', '#448967', '#17646c'][j % 3])
  return finish()
}
function switchyard() {
  const { add, finish } = workshop('Switchyard', 'dusk')
  add('player', 'pilot', 0, 0, 5.72)
  add('floor', 'yard', 0, 0, 0, 14, 2, 16, '#7ba767', 'meadow')
  add('wall', 'start', -1, 0, 7.38, 4, 3.8, 0.47, '#cf663c', 'beam')
  add('wall', 'fence', -0.7, 0, 0.5, 6.2, 2.35, 0.86, '#327883', 'beam')
  add('wall', 'stop', 4.98, 0, 1.4, 0.78, 3.52, 4.4, '#af533e', 'beam')
  for (let j = 0; j < 4; j++)
    add(
      'floor',
      'tread' + j,
      -4.76,
      0.255 * (j + 1),
      3.7 - j * 0.782,
      2.21,
      0.38,
      0.79,
      '#c18351',
      'wood',
    )
  add('floor', 'walkway', -4.76, 1.02, -0.26, 2.21, 0.4, 2.54, '#d99654', 'wood')
  add('floor', 'descent', -4.76, 0.51, -3.36, 2.21, 0.38, 3.65, '#527d88', 'ramp', { riseZ: 1.02 })
  add('light', 'stamp', -4.7, 1.33, -0.27, 0.74, 0.77, 0.68, '#ffd459', 'mail')
  add('switch', 'button', 0, 0.01, -3.78, 1.32, 0.25, 1.32, '#28b594', 'deck', { channel: 1 })
  add('door', 'door', 2.2, 0, -3.81, 0.59, 2.71, 3.68, '#c03e3b', 'beam', { channel: 1 })
  add('portal', 'station', 4.58, 0, -4, 2.26, 2.71, 1.53, '#eda03d', 'bell')
  return finish()
}
function cameraLesson() {
  const { add, finish } = workshop('Camera study')
  add('player', 'pilot', 0, 0, -2.61)
  add('floor', 'meadow', 0, 0, 0, 15, 3.8, 19, '#83bc61', 'meadow')
  add('wall', 'screen', 0, 0, 4.52, 7.3, 3.28, 0.49, '#b65534', 'beam')
  for (const [i, [x, z]] of [
    [-5.8, -7.2],
    [-5.66, -3.69],
    [-6.3, 1.56],
    [-5.9, 6.12],
    [3.6, -7.95],
    [4.32, 7.3],
  ].entries()) {
    add('tree', 'spruce' + i, x, 0, z, 2.1, 3.1 + (i % 3) * 1.12, 2.1, '#2d7a64')
  }
  return finish({ yaw: 0, pitch: 14, distance: 5.2, padding: 0.19, spring: 7.5, avoid: false })
}
export function sampleCharacter(name = 'post') {
  if (name === 'camera') return cameraLesson()
  if (name === 'post') return mountain()
  if (name === 'yard') return switchyard()
  if (name === 'orchard' || name === 'crossing' || name === 'empty')
    return readCharacter(sampleScene(name))
  throw RangeError('Unknown character course')
}
