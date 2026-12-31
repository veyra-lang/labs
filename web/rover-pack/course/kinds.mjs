// The vocabulary of the circuits: every element of a road, as data for menus and editors.
//
// Lengths are metres, times seconds, `side` is -1 left or 1 right. A number is
// [least, most, step, usual]. A choice is { pick: [[value, label], ...], usual }.
// What an element does to the road stands in shapes.mjs under the same name.
export const GROUNDS = [
  [0, 'Asphalt'],
  [1, 'Brick'],
  [2, 'Timber'],
  [3, 'Sand'],
  [4, 'Mud'],
  [5, 'Snow'],
  [6, 'Ice'],
  [7, 'Wet road'],
  [8, 'Stone'],
]
const ground = usual => ({ pick: GROUNDS, usual })
const side = {
  pick: [
    [-1, 'Left'],
    [1, 'Right'],
  ],
  usual: 1,
}
const d = [-5, 5, 0.1, 0]
const phase = [0, 1, 0.05, 0]

export const KINDS = {
  // ---- in the air
  kicker: {
    label: 'Kicker',
    group: 'Air',
    text: 'A ramp. Fast rovers fly, slow ones roll over it.',
    length: [2, 8, 0.5, 4],
    params: { height: [0.2, 1.8, 0.05, 0.7], width: [0, 8, 0.1, 0], d, ground: ground(2) },
    needs: { straight: 14, runup: 8 },
  },
  gap: {
    label: 'Gap jump',
    group: 'Air',
    text: 'A hole behind a ramp. Fly over it, take the lane beside it, or climb out over planks.',
    length: [6, 22, 0.5, 11],
    params: {
      height: [0.3, 1.8, 0.05, 0.8],
      hole: [1.5, 14, 0.1, 4.5],
      depth: [0.8, 3, 0.1, 1.5],
      lane: [0, 3, 0.1, 1.7],
      side,
      by: ground(8),
    },
    needs: { straight: 24, runup: 10 },
  },
  table: {
    label: 'Tabletop',
    group: 'Air',
    text: 'Up, flat, down. Jump the whole of it or drive over.',
    length: [6, 20, 0.5, 11],
    params: { height: [0.3, 2, 0.05, 0.9], top: [1, 9, 0.5, 4] },
    needs: { straight: 20, runup: 8 },
  },
  rhythm: {
    label: 'Rhythm bumps',
    group: 'Air',
    text: 'Round bumps in a row. At the right speed two become one jump.',
    length: [6, 40, 0.5, 16],
    params: { count: [2, 9, 1, 4], height: [0.1, 0.9, 0.05, 0.4], lane: [0, 3, 0.1, 0], side },
    needs: { straight: 16 },
  },
  crest: {
    label: 'Crest',
    group: 'Air',
    text: 'One round hill. The wheels go light on top.',
    length: [5, 40, 0.5, 14],
    params: { height: [0.2, 3, 0.05, 1] },
    needs: {},
  },
  ledge: {
    label: 'Drop',
    group: 'Air',
    text: 'The road rises gently and falls off at once.',
    length: [5, 40, 0.5, 14],
    params: { height: [0.3, 1.6, 0.05, 0.8] },
    needs: { straight: 12 },
  },
  // ---- under the wheels
  washboard: {
    label: 'Washboard',
    group: 'Ground',
    text: 'Ripples that take the grip away. One strip at the side is smooth.',
    length: [4, 40, 0.5, 14],
    params: {
      height: [0.02, 0.14, 0.01, 0.07],
      wave: [0.6, 1.6, 0.05, 0.9],
      lane: [0, 3, 0.1, 1],
      side,
    },
    needs: {},
  },
  moguls: {
    label: 'Moguls',
    group: 'Ground',
    text: 'A field of bumps. There is a way between them.',
    length: [5, 40, 0.5, 16],
    params: { height: [0.1, 0.7, 0.05, 0.35], pitch: [2, 5, 0.1, 3] },
    needs: {},
  },
  logs: {
    label: 'Logs',
    group: 'Ground',
    text: 'Logs across the road.',
    length: [2, 30, 0.5, 10],
    params: { count: [1, 12, 1, 5], height: [0.05, 0.22, 0.01, 0.11] },
    needs: {},
  },
  steps: {
    label: 'Steps',
    group: 'Ground',
    text: 'Turns a slope into stairs. The lane at the side stays a slope.',
    length: [3, 30, 0.5, 10],
    params: { count: [2, 16, 1, 6], lane: [0, 3, 0.1, 1.2], side, ground: ground(8) },
    needs: { slope: 0.05 },
  },
  patch: {
    label: 'Patch',
    group: 'Ground',
    text: 'A piece of another surface: a sand trap, a sheet of ice, a dry strip.',
    length: [2, 60, 0.5, 10],
    params: { ground: ground(3), d, width: [0.6, 12, 0.1, 3] },
    needs: {},
  },
  ford: {
    label: 'Ford',
    group: 'Ground',
    text: 'Shallow water slows the rover. A narrow bridge crosses it.',
    length: [5, 40, 0.5, 12],
    params: {
      depth: [0.15, 0.7, 0.05, 0.35],
      bridge: [0, 3, 0.1, 1.4],
      d,
      ground: ground(8),
    },
    needs: {},
  },
  narrow: {
    label: 'Narrow bridge',
    group: 'Ground',
    text: 'Beside the bridge is deep water. A lane at the side can lead around it.',
    length: [5, 40, 0.5, 12],
    params: {
      bridge: [1.1, 5, 0.1, 2],
      d,
      depth: [0.8, 3, 0.1, 1.6],
      ground: ground(2),
      lane: [0, 3, 0.1, 0],
      side,
      by: ground(3),
    },
    needs: {},
  },
  // ---- the shape of the road
  bowl: {
    label: 'Bowl',
    group: 'Shape',
    text: 'The outer edge curves up like a velodrome and carries speed through the bend.',
    length: [8, 90, 0.5, 24],
    params: { height: [0.4, 3, 0.1, 1.6], side },
    needs: {},
  },
  halfpipe: {
    label: 'Half-pipe',
    group: 'Shape',
    text: 'Both edges curve up.',
    length: [8, 90, 0.5, 24],
    params: { height: [0.4, 3, 0.1, 1.4] },
    needs: {},
  },
  camber: {
    label: 'Camber',
    group: 'Shape',
    text: 'The road leans to one side. Against the bend it throws the rover out.',
    length: [5, 60, 0.5, 14],
    params: { slope: [0.05, 0.4, 0.01, 0.15], side },
    needs: {},
  },
  ditch: {
    label: 'Gutter',
    group: 'Shape',
    text: 'A groove that holds the wheels through a bend.',
    length: [5, 60, 0.5, 16],
    params: { depth: [0.08, 0.5, 0.02, 0.24], d, width: [0.8, 2.4, 0.1, 1.2] },
    needs: {},
  },
  deck: {
    label: 'High deck',
    group: 'Shape',
    text: 'A raised lane. It drops off at the end and at the side.',
    length: [6, 60, 0.5, 20],
    params: {
      height: [0.3, 1.8, 0.05, 0.8],
      width: [1.2, 5, 0.1, 2],
      d,
      ramp: [2, 8, 0.5, 4],
      ground: ground(2),
    },
    needs: { straight: 10 },
  },
  // ---- lines
  split: {
    label: 'Split road',
    group: 'Lines',
    text: 'An island in the middle. Each side has its own ground and its own hill.',
    length: [8, 90, 0.5, 26],
    params: {
      width: [0.6, 4, 0.1, 1],
      d,
      left: { pick: [[-1, 'Same'], ...GROUNDS], usual: -1 },
      right: { pick: [[-1, 'Same'], ...GROUNDS], usual: -1 },
      leftHill: [0, 3, 0.05, 0],
      rightHill: [0, 3, 0.05, 0],
    },
    needs: { width: 3.4 },
  },
  blocks: {
    label: 'Chicane',
    group: 'Lines',
    text: 'Solid blocks from the left and from the right in turn.',
    length: [6, 60, 0.5, 20],
    params: { count: [1, 7, 1, 3], reach: [0.8, 5, 0.1, 2.4], first: side },
    needs: {},
  },
  pillar: {
    label: 'Posts',
    group: 'Lines',
    text: 'Solid posts in the road, left and right of the middle in turn.',
    length: [2, 60, 0.5, 16],
    params: { count: [1, 9, 1, 4], width: [0.3, 1.4, 0.1, 0.5], d: [0, 4, 0.1, 0.9] },
    needs: {},
  },
  tunnel: {
    label: 'Tunnel',
    group: 'Lines',
    text: 'A roof over the road.',
    length: [6, 60, 0.5, 16],
    params: {},
    needs: {},
  },
  // ---- moving, all by the clock of the race and nothing else
  gate: {
    label: 'Swing gate',
    group: 'Moving',
    text: 'A boom closes the left half of the road, then the right half.',
    length: [2, 4, 0.5, 2],
    params: { period: [3, 14, 0.5, 6], open: [0.1, 0.8, 0.05, 0.3], phase },
    needs: {},
    moves: true,
  },
  tram: {
    label: 'Tram crossing',
    group: 'Moving',
    text: 'A tram crosses the road at fixed times.',
    length: [3, 5, 0.5, 4],
    params: { period: [6, 24, 0.5, 11], phase, speed: [2, 9, 0.5, 5], size: [2, 9, 0.5, 5] },
    needs: { width: 2 },
    moves: true,
  },
  swing: {
    label: 'Swinging load',
    group: 'Moving',
    text: 'A load on a rope swings across the road.',
    length: [2, 4, 0.5, 2],
    params: {
      period: [2.5, 9, 0.25, 4.5],
      phase,
      reach: [1, 5, 0.1, 2.4],
      width: [0.6, 2.4, 0.1, 1.2],
    },
    needs: {},
    moves: true,
  },
  slider: {
    label: 'Sliding crate',
    group: 'Moving',
    text: 'A crate on rails runs from one side of the road to the other.',
    length: [2, 4, 0.5, 2],
    params: { period: [3, 14, 0.5, 6], phase, width: [0.8, 4, 0.1, 2] },
    needs: {},
    moves: true,
  },
  drawbridge: {
    label: 'Drawbridge',
    group: 'Moving',
    text: 'Down it is a flat road. Up it is a jump.',
    length: [8, 18, 0.5, 11],
    params: {
      period: [6, 24, 0.5, 12],
      phase,
      open: [0.2, 0.8, 0.05, 0.5],
      hole: [0.5, 5, 0.1, 2],
    },
    needs: { straight: 24, runup: 8 },
    moves: true,
  },
  waves: {
    label: 'Floating road',
    group: 'Moving',
    text: 'Waves run along the road.',
    length: [8, 60, 0.5, 24],
    params: { height: [0.05, 0.5, 0.05, 0.22], wave: [4, 14, 0.5, 8], period: [1.5, 6, 0.1, 3] },
    needs: {},
    moves: true,
  },
  tide: {
    label: 'Tide',
    group: 'Moving',
    text: 'Water rises and falls on a low road. The lane at the side stays dry.',
    length: [8, 60, 0.5, 20],
    params: {
      depth: [0.2, 0.8, 0.05, 0.45],
      period: [8, 40, 1, 18],
      phase,
      lane: [0, 3, 0.1, 1.6],
      side,
    },
    needs: {},
    moves: true,
  },
  belt: {
    label: 'Conveyor',
    group: 'Moving',
    text: 'A belt carries the rover along or against the road.',
    length: [4, 60, 0.5, 16],
    params: { speed: [-3, 4, 0.25, 2], d, width: [1, 8, 0.1, 2.4] },
    needs: {},
    moves: true,
  },
  wind: {
    label: 'Gusts',
    group: 'Moving',
    text: 'Wind pushes across the road and rests again.',
    length: [6, 90, 0.5, 26],
    params: { force: [0.5, 5, 0.25, 2.5], period: [2, 12, 0.5, 5], phase, side },
    needs: {},
    moves: true,
  },
}

/** An element with every number filled in and inside its limits. */
export function complete(item) {
  const kind = KINDS[item.type]
  if (!kind) throw RangeError(`Unknown element "${item.type}".`)
  const number = (v, [least, most, , usual]) =>
    Number.isFinite(v) ? Math.max(least, Math.min(most, v)) : usual
  const all = { type: item.type, s: +item.s || 0, length: number(item.length, kind.length) }
  for (const [name, rule] of Object.entries(kind.params))
    all[name] = Array.isArray(rule)
      ? number(item[name], rule)
      : rule.pick.some(p => p[0] === item[name])
        ? item[name]
        : rule.usual
  return all
}
