import { solver, adapter, rules, chambers } from './gen/glass.mjs'
import { readGame, encodeInput } from '../play/format.mjs'

const spectrum = [
  '#183331',
  '#ff4b41',
  '#4ced9f',
  '#ffdb49',
  '#6aa6ff',
  '#ff7ae2',
  '#58f3ff',
  '#fffff1',
]
const boardSize = 760
const centre = k => ({ x: 92 + 96 * (k % 7), y: 92 + 96 * Math.floor(k / 7) })
const beam = {
  field: 'beam',
  active: 'beam.on',
  x: 'beam.x',
  y: 'beam.y',
  x2: 'beam.endX',
  y2: 'beam.endY',
  alpha: 'beam.alpha',
  tint: 'beam.tint',
  palette: spectrum,
}
const lens = { field: 'playObject', active: 'optic.on', x: 'optic.x', y: 'optic.y' }
const color = { palette: spectrum, tint: 'optic.tint' }
const shell = { ...lens, active: 'optic.mirror', angle: 'optic.face' }
const emitter = { ...lens, active: 'optic.lamp', angle: 'optic.face' }
const socket = { ...lens, active: 'optic.socket' }
const shifted = (read, offset) => ({ read, offset })
const size = scale => ({ read: 'optic.size', scale })
const span = scale => ({ read: 'optic.span', scale })
const rise = scale => ({ read: 'optic.rise', scale })

function graphics() {
  const layers = []
  const add = (id, label, kind, tint, attrs) =>
    layers.push({ id, label, kind, color: tint, ...attrs })
  const plate = { x: 380, y: 380 }
  const tiles = { field: 'seat', x: 'seat.x', y: 'seat.y' }
  const pivot = { ...shell, width: span(74), radius: 5 }
  const text = (id, words, active, color) =>
    add(id, words, 'text', color, { x: 380, y: 746, width: 620, height: 16, text: words, active })
  add('base', 'Cast frame|Литая рама', 'rect', '#568083', {
    ...plate,
    width: 708,
    height: 708,
    radius: 29,
    stroke: '#152d33',
    strokeWidth: 5,
    finish: 'metal',
    shadow: 9,
  })
  add('lip', 'Inset|Фаска', 'rect', '#0c2229', {
    ...plate,
    width: 687,
    height: 687,
    radius: 21,
    stroke: '#083036',
    strokeWidth: 3,
  })
  add('plate', 'Optical plate|Плита', 'rect', '#123535', {
    ...plate,
    width: 671,
    height: 671,
    radius: 14,
  })
  add('cells', 'Chassis|Панели', 'rect', '#1c4646', {
    ...tiles,
    width: 91,
    height: 91,
    radius: 9,
    stroke: '#306061',
    strokeWidth: 1,
  })
  add('bore', 'Mounting hole|Отверстие', 'disc', '#0a2429', {
    ...tiles,
    radius: 5.5,
    stroke: '#4f7a77',
    strokeWidth: 1.2,
  })
  add('tap', 'Centre|Центр', 'disc', '#436966', { ...tiles, radius: 1.5 })
  for (const [i, [x, y]] of [
    [32, 32],
    [728, 32],
    [728, 728],
    [32, 728],
  ].entries()) {
    add('screw' + i, 'Fastener|Винт', 'disc', '#c6d6c6', {
      x,
      y,
      radius: 8.5,
      finish: 'metal',
      stroke: '#102b2f',
      strokeWidth: 2,
    })
    add('slot' + i, 'Recess|Шлиц', 'rect', '#293d40', {
      x,
      y,
      width: 11,
      height: 2.6,
      radius: 1.3,
      angle: i * 0.9 + 0.4,
    })
  }
  add('housing', 'Optical mount|Оправа', 'disc', '#092127', {
    ...lens,
    radius: size(42),
    shadow: 5,
    stroke: '#59877f',
    strokeWidth: 1,
  })
  add('bezel', 'Chrome rim|Металлический кант', 'disc', '#477276', {
    ...lens,
    radius: size(38.5),
    finish: 'metal',
  })
  add('cavity', 'Cavity|Гнездо', 'disc', '#112e35', {
    ...lens,
    radius: size(32.5),
    stroke: '#092428',
    strokeWidth: 1.7,
  })
  add('ray', 'Laser|Луч', 'line', '#f4f8d7', {
    ...beam,
    width: 'beamWidth',
    finish: 'glow',
    glow: 'haloSize',
  })
  add('photon', 'Moving pulse|Импульс', 'disc', '#ffffff', {
    field: 'beam',
    active: 'beam.dot',
    x: 'beam.dotX',
    y: 'beam.dotY',
    radius: 3.9,
    glow: 7,
  })
  add('prism', 'Splitter|Делитель', 'polygon', '#54e7d4', {
    ...shell,
    active: 'optic.splitter',
    sides: 3,
    width: span(55),
    height: rise(52),
    angle: shifted('optic.face', Math.PI / 2),
    finish: 'glass',
    stroke: '#dcfffa',
    strokeWidth: 1.6,
  })
  add('clamp', 'Mirror frame|Крепёж', 'rect', '#07181f', { ...pivot, height: rise(17), shadow: 4 })
  add('mirror', 'Mirror|Зеркало', 'rect', '#9fc6cd', {
    ...pivot,
    height: rise(12),
    finish: 'metal',
    stroke: '#d6f1e9',
    strokeWidth: 1.2,
  })
  add('reflector', 'Reflecting edge|Отражающий край', 'rect', '#effffa', {
    ...pivot,
    width: span(53),
    height: rise(4),
    finish: 'glass',
    radius: 2,
  })
  for (const end of ['pin', 'tip']) {
    const centre = { ...shell, x: 'optic.' + end + 'X', y: 'optic.' + end + 'Y' }
    add(end + 'Cap', 'Hinge|Ось', 'disc', '#ed9957', {
      ...centre,
      radius: 6.7,
      finish: 'metal',
      stroke: '#432313',
      strokeWidth: 1.2,
    })
    add(end + 'Arm', 'Hinge slot|Прорезь', 'rect', '#6d4325', {
      ...centre,
      width: 7,
      height: 2,
      radius: 1,
    })
  }
  add('lampBody', 'Source|Источник', 'rect', '#37565c', {
    ...emitter,
    width: span(63),
    height: rise(41),
    radius: 8,
    finish: 'metal',
    stroke: '#0b252e',
    strokeWidth: 2.5,
  })
  add('emitter', 'Emitter|Излучатель', 'rect', '#abc8ce', {
    ...emitter,
    ...color,
    width: span(54),
    height: rise(28),
    radius: 6,
    finish: 'enamel',
    glow: 6,
  })
  add('nozzle', 'Emitter end|Выход луча', 'rect', '#faffee', {
    ...emitter,
    x: 'optic.sideX',
    y: 'optic.sideY',
    width: 8,
    height: rise(31),
    radius: 3,
    shadow: 2,
  })
  add('targetBody', 'Receiver|Приёмник', 'polygon', '#63868a', {
    ...socket,
    width: span(63),
    height: rise(63),
    angle: Math.PI / 8,
    sides: 8,
    finish: 'metal',
    stroke: '#051b20',
    strokeWidth: 3,
  })
  add('targetHue', 'Required light|Нужный свет', 'ring', '#ffffec', {
    ...socket,
    ...color,
    radius: size(24),
    strokeWidth: 8,
    glow: 7,
  })
  add('socket', 'Empty lens|Линза', 'disc', '#071a20', {
    ...socket,
    radius: size(18),
    finish: 'glass',
  })
  add('captured', 'Incoming light|Полученный свет', 'disc', '#baf7da', {
    ...socket,
    active: 'optic.live',
    radius: size(13),
    tint: 'optic.seen',
    palette: spectrum,
    finish: 'glass',
    glow: 8,
  })
  add('lit', 'Matched|Совпадение', 'ring', '#effffa', {
    ...socket,
    active: 'optic.matches',
    radius: size(35),
    strokeWidth: 3,
    glow: 8,
  })
  add('check', 'Matched|Совпадение', 'path', '#0d272c', {
    ...socket,
    active: 'optic.matches',
    width: 26,
    height: 24,
    points: [-1, -0.08, -0.71, -0.4, -0.23, 0.07, 0.63, -0.86, 0.97, -0.55, -0.2, 0.83],
  })
  for (const [i, key] of ['red', 'green', 'blue'].entries()) {
    const bead = {
      ...lens,
      active: 'optic.' + key,
      x: shifted('optic.x', (i - 1) * 11),
      y: shifted('optic.y', 32),
    }
    add(key + 'Port', 'Channel|Канал', 'disc', '#091b1f', { ...bead, radius: 5.2 })
    add(key + 'Bit', 'Component|Составляющая', 'disc', spectrum[1 << i], { ...bead, radius: 3.6 })
  }
  add('phase', 'Delay|Задержка', 'text', '#ffffff', {
    ...lens,
    active: 'optic.delayed',
    text: '{value}',
    value: 'optic.number',
    width: 22,
    height: 20,
    stroke: '#1d3037',
    strokeWidth: 2,
  })
  add('active', 'Selected|Выбрано', 'rect', '#f4e3a9', {
    ...lens,
    active: 'optic.focused',
    width: 87,
    height: 87,
    radius: 17,
    alpha: 0.13,
  })
  add('focus', 'Selected|Выбрано', 'ring', '#ffd782', {
    ...lens,
    active: 'optic.focused',
    radius: 43,
    strokeWidth: 2.5,
  })
  add('collision', 'Occupied|Занято', 'ring', '#ff765c', {
    ...lens,
    active: 'optic.blocked',
    radius: 30,
    strokeWidth: 8,
  })
  text(
    'conflict',
    'Separate the pieces and keep a source and receiver|Разнесите детали. Нужны источник и приёмник.',
    'conflict',
    '#ffc49d',
  )
  text(
    'noRoute',
    'No confirmed hint for this layout|Для этой схемы подсказки нет',
    'unverified',
    '#ffc49d',
  )
  text(
    'untimed',
    'Layout changed. Match colours only.|Схема изменена. Совместите только цвета.',
    'untimedHint',
    '#c2e9df',
  )
  text(
    'timing',
    'Tap a source to delay its pulse|Коснитесь источника, чтобы задержать импульс',
    'timedHint',
    '#c2e9df',
  )
  add('ready', 'Synchronized|Готово', 'text', '#ffffff', {
    x: 380,
    y: 14,
    width: 470,
    height: 16,
    text: 'Test the pulses|Запустите импульсы',
    active: 'cooling',
  })
  add('sending', 'Pulses in flight|Импульсы в пути', 'text', '#ffffff', {
    x: 380,
    y: 14,
    width: 470,
    height: 16,
    text: 'Pulses in flight|Импульсы в пути',
    active: 'firing',
  })
  add('late', 'Arrival gap|Разница во времени', 'text', '#ffd89d', {
    x: 380,
    y: 14,
    width: 470,
    height: 16,
    text: 'Arrival gap in beats · {value}|Разница в тактах · {value}',
    value: 'arrivalGap',
    active: 'mismatch',
  })
  return layers
}

function chamberData(index) {
  if (!Number.isInteger(index) || index < 1 || index > chambers.length)
    throw RangeError('Choose a Glass chamber from 1 to 9.')
  return chambers[index - 1]
}

const actions = [
  { id: 'left', label: 'Previous|Назад', keys: ['ArrowLeft', 'ArrowUp'], touch: 'none' },
  { id: 'right', label: 'Next|Дальше', keys: ['ArrowRight', 'ArrowDown'], touch: 'none' },
  { id: 'turn', label: 'Turn|Повернуть', keys: ['Space'], touch: 'none' },
  { id: 'undo', label: 'Undo|Отменить', keys: ['KeyZ'], touch: 'button' },
  { id: 'hint', label: 'Hint|Подсказка', keys: ['KeyH'], touch: 'button' },
  { id: 'fire', label: 'Send|Импульс', keys: ['Enter'], touch: 'button' },
]
export function glassProject(chamber = 7) {
  const level = chamberData(chamber)
  const timed = chamber >= 8
  const types = [
    null,
    ['mirror', 'Mirror', 'Зеркало'],
    ['splitter', 'Splitter', 'Делитель'],
    ['lamp', 'Source', 'Источник'],
    ['target', 'Receiver', 'Приёмник'],
  ]
  const objects = level.pieces.map(([cell, tag, way, value]) => {
    const [key, en, ru] = types[tag]
    const angle =
      tag <= 2 ? ((way === 0 ? 1 : -1) * Math.PI) / 4 : tag === 3 ? (way * Math.PI) / 2 : 0
    return {
      id: key + cell,
      label: en + ' ' + (cell + 1) + '|' + ru + ' ' + (cell + 1),
      tag,
      ...centre(cell),
      width: 79,
      height: 79,
      radius: 39.5,
      angle,
      value,
    }
  })
  const instructions = timed
    ? 'Tap mirrors to rotate. Tap sources to set a delay from 0 to 5. Send all pulses to the receiver together.|Касайтесь зеркал для поворота. Задайте источникам задержку от 0 до 5. Импульсы должны прийти одновременно.'
    : 'Tap a mirror to rotate it. A triangle splits the beam. Match the colour dots below each receiver. Arrow keys select, Space turns.|Коснитесь зеркала, чтобы его повернуть. Треугольник разделяет луч. Приёмник должен получить цвета точек под ним. Стрелками выберите зеркало, пробелом поверните.'
  const selected = structuredClone(actions)
  if (!timed) selected.at(-1).touch = 'none'
  return readGame({
    format: 'veyra.game.1',
    name: 'Prism Foundry|Мастерская призм',
    goal: timed
      ? 'Synchronise the pulses|Совместите импульсы'
      : 'Light every receiver|Зажгите все приёмники',
    instructions,
    width: boardSize,
    height: boardSize,
    hz: 60,
    background: '#092328',
    surface: 'slate',
    grid: { size: 96, x: 92, y: 92 },
    modules: [
      { name: 'glass.vey', source: solver },
      { name: 'optics.vey', source: adapter },
    ],
    source: rules.replace('arrange(6)', 'arrange(' + (chamber - 1) + ')'),
    objects,
    actions: selected,
    parameters: [
      {
        id: 'beamWidth',
        label: 'Beam width|Ширина луча',
        type: 'real',
        value: 6,
        min: 2,
        max: 14,
        step: 0.5,
      },
      {
        id: 'haloSize',
        label: 'Bloom|Свечение',
        type: 'real',
        value: 12,
        min: 0,
        max: 36,
        step: 1,
      },
      {
        id: 'pulseSpeed',
        label: 'Pulses per second|Импульсов в секунду',
        type: 'real',
        value: 1.5,
        min: 0.25,
        max: 5,
        step: 0.25,
      },
      {
        id: 'pointsPerLens',
        label: 'Points per lens|Очков за линзу',
        type: 'int',
        value: 100,
        min: 20,
        max: 500,
        step: 10,
      },
    ],
    values: [
      { id: 'locked', label: 'Matched|Готово' },
      { id: 'required', label: 'Receivers|Приёмники' },
      { id: 'moves', label: 'Turns|Ходы' },
      { id: 'turnScore', label: 'Score|Очки' },
      { id: 'chosenX', label: 'Selection X|Выбор X', hidden: true, axis: 'x', trace: 'cursor' },
      { id: 'chosenY', label: 'Selection Y|Выбор Y', hidden: true, axis: 'y', trace: 'cursor' },
    ],
    outcome: { read: 'puzzleStatus', win: 1, lose: 2 },
    graphics: structuredClone(graphics()),
    events: [
      {
        id: 'turn',
        label: 'Turn|Поворот',
        effect: 'ring',
        color: '#fce39c',
        duration: 0.35,
        count: 1,
      },
      {
        id: 'lock',
        label: 'Match|Совпадение',
        effect: 'spark',
        color: '#dbffcf',
        duration: 0.64,
        count: 13,
      },
      {
        id: 'hint',
        label: 'Hint|Подсказка',
        effect: 'pulse',
        color: '#ffe875',
        duration: 0.9,
        count: 5,
      },
      {
        id: 'finish',
        label: 'Clear|Решено',
        effect: 'burst',
        color: '#edfbb3',
        duration: 1.5,
        count: 64,
      },
    ],
  })
}

export function glassRun(chamber = 7) {
  const { route, flight } = chamberData(chamber),
    command = { actions }
  const tape = []
  const idle = n => {
    for (let i = 0; i < n; i++) tape.push(0)
  }
  for (const cell of route) {
    const target = centre(cell)
    const pointer = { x: target.x / boardSize, y: target.y / boardSize }
    idle(31)
    tape.push(encodeInput(command, { pointer: { ...pointer, down: true } }))
  }
  if (flight) {
    idle(30)
    tape.push(encodeInput(command, { actions: ['fire'] }))
    idle(flight - 1)
  }
  idle(35)
  return Int32Array.from(tape)
}
