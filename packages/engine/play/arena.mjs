import { arenaSource } from './arena-source.mjs'
import { encodeInput, readGame } from './format.mjs'

const width = 960,
  height = 540,
  hz = 120
const markers = [
  [
    1,
    'reef',
    'Reef',
    [
      [300, 168, 51, 0.1],
      [626, 159, 40, -0.2],
      [470, 274, 54, 0.36],
      [291, 374, 39, -0.32],
      [675, 373, 44, 0.12],
      [792, 258, 26, -0.1],
    ],
  ],
  [
    2,
    'gate',
    'Patrol dock',
    [
      [928, 181, 15],
      [424, 510, 15],
      [32, 350, 15],
      [530, 30, 15],
    ],
  ],
  [
    3,
    'post',
    'Mail buoy',
    [
      [132, 92, 17],
      [483, 89, 17],
      [850, 92, 17],
      [850, 449, 17],
      [477, 455, 17],
      [132, 446, 17],
    ],
  ],
  [4, 'start', 'Boat mooring', [[132, 270, 24]]],
]
const objects = markers.flatMap(([tag, prefix, label, points]) =>
  points.map(([x, y, radius, angle = 0], n) => ({
    id: prefix + (n + 1),
    label: label + ' ' + (n + 1),
    tag,
    x,
    y,
    radius,
    angle,
    width: 2 * radius,
    height: 2 * radius,
  })),
)
const actions = [
  { id: 'left', label: 'Left', keys: ['ArrowLeft', 'KeyA'], touch: 'left' },
  { id: 'right', label: 'Right', keys: ['ArrowRight', 'KeyD'], touch: 'right' },
  { id: 'up', label: 'Up', keys: ['ArrowUp', 'KeyW'], touch: 'up' },
  { id: 'down', label: 'Down', keys: ['ArrowDown', 'KeyS'], touch: 'down' },
  { id: 'dash', label: 'Boost', keys: ['Space', 'ShiftLeft', 'ShiftRight'], touch: 'button' },
]
const parameters = [
  ['deliveryGoal', 'Mail to collect', 8, 1, 36, 1],
  ['roundSeconds', 'Round length (s)', 60, 10, 60, 5],
  ['startingHull', 'Hull strength', 5, 1, 10, 1],
  ['cruise', 'Cruise speed', 242, 100, 420, 2, 'real'],
  ['pursuit', 'Patrol speed', 96, 60, 240, 2, 'real'],
  ['spawnTicks', 'Patrol interval (ticks)', 250, 60, 360, 5],
  ['recoveryTicks', 'Boost cooldown (ticks)', 204, 60, 480, 6],
].map(([id, label, value, min, max, step, type = 'int']) => ({
  id,
  label,
  value,
  min,
  max,
  step,
  type,
}))
const values = [
  { id: 'mail', label: 'Mail' },
  { id: 'target', label: 'Goal' },
  { id: 'hearts', label: 'Hull' },
  { id: 'seconds', label: 'Time', unit: 's' },
  { id: 'charge', label: 'Boost', unit: '%' },
  { id: 'boatX', label: 'Boat X', digits: 1, hidden: true, axis: 'x', trace: 'boat' },
  { id: 'boatY', label: 'Boat Y', digits: 1, hidden: true, axis: 'y', trace: 'boat' },
  { id: 'knockedOut', label: 'Patrols sunk', hidden: true },
  { id: 'strikes', label: 'Hits taken', hidden: true },
]
const events = [
  ['wake', 'Wake', 'trail', '#f8fff8', 0.49, 5],
  ['hit', 'Impact', 'burst', '#ff4834', 0.55, 20],
  ['break', 'Sinking', 'spark', '#ff9860', 0.48, 18],
  ['dash', 'Boost', 'ring', '#ffffec', 0.38, 1],
  ['pickup', 'Mail', 'spark', '#ffdc5e', 0.52, 18],
  ['repair', 'Repair', 'pulse', '#6df68a', 0.6, 2],
].map(([id, label, effect, color, duration, count]) => ({
  id,
  label,
  effect,
  color,
  duration,
  count,
}))

const places = tag => ({
  field: 'playObject',
  x: 'playObject.x',
  y: 'playObject.y',
  when: { read: 'playObject.tag', equals: tag },
})
const reef = {
  ...places(1),
  kind: 'path',
  points: [
    -0.95, -0.22, -0.82, -0.51, -0.65, -0.57, -0.56, -0.8, -0.23, -0.93, 0.12, -0.97, 0.4, -0.79,
    0.64, -0.76, 0.9, -0.47, 0.83, -0.25, 0.97, 0.03, 0.89, 0.42, 0.74, 0.5, 0.52, 0.83, 0.23, 0.92,
    0.05, 0.82, -0.21, 0.97, -0.47, 0.85, -0.65, 0.68, -0.78, 0.65, -0.94, 0.35, -0.88, 0.13, -1,
    0.02,
  ],
  radius: 'playObject.radius',
  angle: 'playObject.angle',
}
const gate = places(2)
const post = { ...places(3), active: 'mooring.available' }
const boat = { x: 'boatX', y: 'boatY' }
const patrol = { field: 'patrol', x: 'patrol.x', y: 'patrol.y', active: 'patrol.life' }
const graphics = [
  {
    ...places(4),
    id: 'dock',
    label: 'Start',
    kind: 'ring',
    radius: 23,
    color: '#ecfff7',
    strokeWidth: 3,
    alpha: 0.6,
  },
  {
    ...reef,
    id: 'shelf',
    label: 'Submerged ledge',
    radius: { read: 'playObject.radius', offset: 10 },
    x: { read: 'playObject.x', offset: 3 },
    y: { read: 'playObject.y', offset: 5 },
    color: '#155d62',
    alpha: 0.36,
  },
  {
    ...reef,
    id: 'surf',
    label: 'Surf',
    radius: { read: 'playObject.radius', offset: 8 },
    color: '#c4f6df',
    alpha: 0.3,
  },
  {
    ...reef,
    id: 'reef',
    label: 'Reefs',
    finish: 'stone',
    color: '#697775',
    stroke: '#334b50',
    strokeWidth: 1.4,
    shadow: 6,
  },
  {
    ...gate,
    id: 'spawn',
    label: 'Patrol docks',
    kind: 'polygon',
    sides: 4,
    radius: 16,
    color: '#e9fff0',
    stroke: '#963a32',
    strokeWidth: 2,
    shadow: 3,
  },
  {
    ...gate,
    id: 'signal',
    label: 'Signals',
    kind: 'disc',
    radius: 6,
    color: '#ee5538',
    finish: 'glass',
  },
  {
    ...gate,
    id: 'warning',
    label: 'Launch',
    kind: 'ring',
    radius: { read: 'mooring.warning', scale: -19, offset: 40 },
    alpha: 'mooring.warning',
    color: '#f53b21',
    strokeWidth: 4,
  },
  {
    ...places(3),
    id: 'anchor',
    label: 'Buoy anchors',
    kind: 'disc',
    radius: 5,
    color: '#447879',
  },
  {
    ...post,
    id: 'buoy',
    label: 'Mail buoys',
    kind: 'ring',
    radius: { read: 'pulse', scale: 1.6, offset: 18 },
    color: '#ffd442',
    strokeWidth: 4,
    glow: 7,
  },
  {
    ...post,
    id: 'letter',
    label: 'Letters',
    kind: 'rect',
    width: 23,
    height: 16,
    radius: 2,
    color: '#ffeb83',
    stroke: '#79451d',
    strokeWidth: 2,
    shadow: 3,
  },
  {
    ...post,
    id: 'flap',
    label: 'Envelopes',
    kind: 'path',
    points: [-1, -1, 1, -1, 0, 0.3],
    width: 21,
    height: 15,
    color: '#fff6cd',
    stroke: '#79451d',
    strokeWidth: 1.4,
  },
  {
    ...patrol,
    id: 'fins',
    label: 'Patrol fins',
    kind: 'path',
    angle: 'patrol.angle',
    points: [
      0.39, 0, -0.27, -1, -0.84, -0.93, -0.42, -0.45, -1, -0.28, -0.48, 0, -1, 0.28, -0.42, 0.45,
      -0.84, 0.93, -0.27, 1,
    ],
    width: 33,
    height: 29,
    color: '#a53229',
    stroke: '#61282b',
    strokeWidth: 1.6,
    shadow: 3,
  },
  {
    ...patrol,
    id: 'drone',
    label: 'Patrols',
    kind: 'kite',
    angle: 'patrol.angle',
    width: 30,
    height: 23,
    radius: 14,
    finish: 'enamel',
    color: '#ef543a',
    stroke: '#642f2a',
    strokeWidth: 2,
    glow: 8,
    shadow: 4,
  },
  { ...patrol, id: 'eye', label: 'Patrol lamps', kind: 'disc', radius: 3, color: '#fff7dd' },
  {
    id: 'helm',
    label: 'Heading',
    kind: 'ring',
    active: 'hint',
    x: 'aimX',
    y: 'aimY',
    radius: 11,
    color: '#ffffff',
    strokeWidth: 2,
  },
  {
    ...boat,
    id: 'shield',
    label: 'Shield',
    kind: 'ring',
    active: 'shield',
    radius: 25,
    color: '#ffffff',
    strokeWidth: 2.5,
    glow: 9,
  },
  {
    ...boat,
    id: 'pilot',
    label: 'Mail boat',
    kind: 'path',
    points: [1, 0, -0.8, -1, -0.46, 0, -0.8, 1],
    width: 42,
    height: 30,
    angle: 'heading',
    finish: 'enamel',
    color: '#fffcde',
    stroke: '#153e4c',
    strokeWidth: 2,
    shadow: 5,
  },
  {
    ...boat,
    id: 'cabin',
    label: 'Cabin',
    kind: 'disc',
    radius: 5,
    color: '#00676a',
    finish: 'glass',
    stroke: '#0a3841',
    strokeWidth: 1,
  },
]

export function arenaProject() {
  return readGame({
    format: 'veyra.game.1',
    name: 'Tidepost',
    width,
    height,
    hz,
    goal: 'Pick up the gold letters and keep your hull intact until the timer runs out.',
    instructions:
      'Steer with WASD, arrows or by holding a point on the water. Press Space or Boost to ram red patrols. Every fourth letter repairs one hull point.',
    portrait: 'rotate',
    surface: 'water',
    background: '#76c9c7',
    source: arenaSource,
    parameters,
    actions,
    objects,
    values,
    events,
    graphics,
    outcome: { read: 'result', win: 1, lose: 2 },
  })
}

// A held pointer steers to one buoy at a time. The same compact commands
// are available to a human player at any resolution.
export function arenaRun() {
  const route = objects.filter(o => o.tag === 3)
  const inputs = new Int32Array(hz * 60)
  for (let i = 0, from = 0; from < inputs.length; i++) {
    const at = route[i % route.length]
    const end = Math.min(inputs.length, from + (i === 0 ? 120 : 174))
    const pointer = { x: at.x / width, y: at.y / height, down: true }
    inputs.fill(encodeInput({ actions }, { pointer }), from, end)
    if (i % 2 === 1 && from + 67 < end)
      inputs[from + 67] = encodeInput({ actions }, { pointer, actions: ['dash'] })
    from = end
  }
  return inputs
}
