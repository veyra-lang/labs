// Things beside the road that break: what they are, what they weigh, what they
// are made of and where they stand. Plain data and plain arithmetic, so that a
// race server can read it too.
import { marked } from './course/bends.mjs'
import { prepare } from './course/pilot.mjs'
import { fill } from './groups.mjs'
import { dice, layout } from './race.mjs'

const Q = Math.SQRT1_2

// ---- bodies ----
// box:  half sizes. can: half height, radius below, radius above. ball: radius.
// mass in kg, hop = how much of a fall comes back, grip = friction on the road,
// of = what it sounds like.
const box = (x, y, z, mass, of, more) => ({ type: 'box', half: [x, y, z], mass, of, ...more })
const can = (h, r0, r1, mass, of, more) => ({
  type: 'can',
  half: [Math.max(r0, r1), h, Math.max(r0, r1)],
  r0,
  r1,
  mass,
  of,
  ...more,
})
const ball = (r, mass, of, more) => ({ type: 'ball', half: [r, r, r], mass, of, ...more })

export const SHAPES = {
  cone: can(0.2, 0.125, 0.028, 0.5, 'plastic', { hop: 0.42, low: 0.09 }),
  drum: can(0.25, 0.17, 0.17, 1.6, 'plastic', { hop: 0.4 }),
  barrier: box(0.475, 0.25, 0.13, 1.8, 'plastic'),
  plank: box(0.475, 0.075, 0.012, 0.55, 'plastic', { hop: 0.35 }),
  trestle: box(0.016, 0.245, 0.13, 0.35, 'metal'),
  fence: box(0.6, 0.25, 0.03, 2.2, 'wood'),
  picket: box(0.043, 0.25, 0.008, 0.16, 'wood', { hop: 0.36 }),
  rail: box(0.3, 0.022, 0.012, 0.14, 'wood', { hop: 0.34 }),
  crate: box(0.21, 0.21, 0.21, 4.5, 'wood'),
  slat: box(0.21, 0.062, 0.009, 0.32, 'wood', { hop: 0.36 }),
  panel: box(0.192, 0.205, 0.016, 0.62, 'wood', { hop: 0.3 }),
  hatch: box(0.21, 0.012, 0.21, 0.6, 'wood', { hop: 0.3 }),
  pallet: box(0.4, 0.275, 0.055, 3, 'wood'),
  batten: box(0.4, 0.04, 0.009, 0.3, 'wood', { hop: 0.36 }),
  beam: box(0.026, 0.275, 0.034, 0.42, 'wood', { hop: 0.32 }),
  parcelL: box(0.19, 0.13, 0.15, 1.1, 'card', { hop: 0.16 }),
  parcelM: box(0.14, 0.1, 0.13, 0.6, 'card', { hop: 0.18 }),
  parcelS: box(0.1, 0.085, 0.1, 0.35, 'card', { hop: 0.2 }),
  giftL: box(0.16, 0.13, 0.15, 0.8, 'card', { hop: 0.2 }),
  giftS: box(0.1, 0.09, 0.1, 0.35, 'card', { hop: 0.24 }),
  tray: box(0.2, 0.075, 0.15, 0.7, 'wood', { hop: 0.25 }),
  apple: ball(0.036, 0.09, 'fruit', { hop: 0.38, grip: 0.35 }),
  orange: ball(0.04, 0.1, 'fruit', { hop: 0.38, grip: 0.35 }),
  bin: can(0.25, 0.13, 0.155, 2.3, 'metal', { hop: 0.34 }),
  cap: can(0.02, 0.165, 0.15, 0.4, 'metal', { hop: 0.45 }),
  wad: ball(0.035, 0.03, 'card', { hop: 0.25, grip: 0.8 }),
  planter: box(0.35, 0.14, 0.14, 5, 'wood'),
  side: box(0.35, 0.125, 0.012, 0.6, 'wood', { hop: 0.3 }),
  end: box(0.012, 0.125, 0.125, 0.3, 'wood', { hop: 0.3 }),
  soil: box(0.27, 0.055, 0.11, 2.4, 'soft', { hop: 0, grip: 1.4 }),
  tuft: ball(0.12, 0.4, 'leaf', { hop: 0.05, grip: 1 }),
  hay: box(0.31, 0.2, 0.18, 6, 'soft', { hop: 0.12, grip: 0.9 }),
  wisp: box(0.1, 0.19, 0.17, 1.6, 'soft', { hop: 0.08, grip: 1 }),
  bag: box(0.155, 0.06, 0.1, 1.3, 'soft', { hop: 0.02, grip: 1.1 }),
  board: box(0.45, 0.17, 0.011, 0.9, 'metal', { hop: 0.36 }),
  post: box(0.013, 0.35, 0.013, 0.3, 'metal', { hop: 0.36 }),
  flag: can(0.62, 0.012, 0.012, 0.3, 'plastic', { hop: 0.2 }),
  stand: box(0.12, 0.55, 0.12, 1.5, 'metal', { low: 0.22 }),
  lamp: can(0.1, 0.065, 0.075, 0.5, 'glass', { hop: 0.25 }),
  tree: can(0.7, 0.13, 0.2, 5, 'wood', { low: 0.17, hop: 0.1 }),
  spike: can(0.18, 0.04, 0.006, 0.18, 'ice', { hop: 0.3, grip: 0.12 }),
  shard: can(0.09, 0.04, 0.006, 0.07, 'ice', { hop: 0.3, grip: 0.12 }),
  snowL: ball(0.225, 4, 'snow', { hop: 0.05, grip: 0.7 }),
  snowM: ball(0.165, 1.8, 'snow', { hop: 0.05, grip: 0.7 }),
  snowS: ball(0.12, 0.7, 'snow', { hop: 0.05, grip: 0.7 }),
  hat: can(0.06, 0.1, 0.075, 0.15, 'card', { hop: 0.2 }),
  broom: box(0.012, 0.42, 0.012, 0.25, 'wood', { hop: 0.3 }),
}
export const SHAPE_NAMES = Object.keys(SHAPES)

// ---- things ----
// foot: half width across the road and half depth along it, h: height,
// crack: speed of the hit in m/s that takes it apart, hold: share of its mass
// that a rover feels, sway: stands on something that bends and swings back,
// heap: loose stuff that bursts.
const piece = (shape, x, y, z, turn) => ({ shape, at: [x, y, z], turn: turn ?? [0, 0, 0, 1] })
const about = {
  x: a => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)],
  z: a => [0, 0, Math.sin(a / 2), Math.cos(a / 2)],
  y: a => [0, Math.sin(a / 2), 0, Math.cos(a / 2)],
}
const side = [0, Q, 0, Q] // turned a quarter about y

export const KINDS = {
  cone: { foot: [0.12, 0.12], h: 0.4, whole: 'cone', hold: 1 },
  drum: { foot: [0.17, 0.17], h: 0.5, whole: 'drum', hold: 1 },
  barrier: {
    foot: [0.475, 0.13],
    h: 0.5,
    whole: 'barrier',
    crack: 4.2,
    hold: 1,
    pieces: [
      piece('plank', 0, 0.405, 0.03),
      piece('plank', 0, 0.2, 0.03),
      piece('trestle', -0.37, 0.245, 0),
      piece('trestle', 0.37, 0.245, 0),
    ],
  },
  fence: {
    foot: [0.6, 0.03],
    h: 0.5,
    whole: 'fence',
    crack: 2.4,
    hold: 0.8,
    pieces: [
      ...[-3, -2, -1, 0, 1, 2, 3].map(k => piece('picket', k * 0.172, 0.25, 0.02)),
      ...[0.13, 0.37].flatMap(y => [piece('rail', -0.3, y, 0), piece('rail', 0.3, y, 0)]),
    ],
  },
  crate: {
    foot: [0.21, 0.21],
    h: 0.42,
    whole: 'crate',
    crack: 3.4,
    hold: 1,
    pieces: [
      ...[0.073, 0.21, 0.347].flatMap(y => [
        piece('slat', 0, y, 0.201),
        piece('slat', 0, y, -0.201),
      ]),
      piece('panel', -0.194, 0.21, 0, side),
      piece('panel', 0.194, 0.21, 0, side),
      piece('hatch', 0, 0.408, 0),
    ],
  },
  pallet: {
    foot: [0.4, 0.06],
    h: 0.55,
    whole: 'pallet',
    crack: 4,
    hold: 1,
    pieces: [
      ...[0.04, 0.157, 0.275, 0.392, 0.51].map(y => piece('batten', 0, y, 0.046)),
      ...[-0.374, 0, 0.374].map(x => piece('beam', x, 0.275, 0)),
    ],
  },
  parcels: {
    foot: [0.32, 0.17],
    h: 0.66,
    crack: 0,
    hold: 0.7,
    pieces: [
      piece('parcelL', -0.13, 0.13, 0, about.y(0.06)),
      piece('parcelM', 0.215, 0.1, 0.01, about.y(-0.12)),
      piece('parcelL', -0.09, 0.39, 0.01, about.y(-0.09)),
      piece('parcelS', 0.225, 0.285, 0, about.y(0.3)),
      piece('parcelM', -0.11, 0.62, 0, about.y(0.17)),
      piece('parcelS', 0.02, 0.805, 0.01, about.y(-0.35)),
    ].slice(0, 5),
  },
  gifts: {
    foot: [0.29, 0.16],
    h: 0.5,
    crack: 0,
    hold: 0.7,
    pieces: [
      piece('giftL', -0.12, 0.13, 0, about.y(0.1)),
      piece('giftS', 0.16, 0.09, 0.02, about.y(-0.3)),
      piece('giftS', -0.17, 0.35, 0.01, about.y(0.4)),
      piece('giftS', 0.03, 0.35, 0, about.y(-0.1)),
      piece('giftS', -0.06, 0.53, 0, about.y(0.25)),
    ],
  },
  fruit: {
    foot: [0.21, 0.16],
    h: 0.4,
    crack: 0,
    hold: 0.8,
    pieces: [
      piece('tray', 0, 0.075, 0),
      piece('tray', 0.01, 0.228, 0, about.y(0.05)),
      ...Array.from({ length: 12 }, (_, k) =>
        piece(
          (k * 7) % 5 < 3 ? 'apple' : 'orange',
          ((k % 4) - 1.5) * 0.082,
          0.322 + (k % 3) * 0.006,
          (Math.floor(k / 4) - 1) * 0.078,
        ),
      ),
    ],
  },
  bin: {
    foot: [0.16, 0.16],
    h: 0.55,
    crack: 0,
    hold: 0.9,
    pieces: [
      piece('bin', 0, 0.25, 0),
      piece('cap', 0, 0.52, 0),
      piece('wad', 0.04, 0.42, 0.03),
      piece('wad', -0.05, 0.4, -0.03),
      piece('wad', 0.01, 0.36, -0.06),
      piece('wad', -0.02, 0.44, 0.05),
    ],
  },
  planter: {
    foot: [0.35, 0.14],
    h: 0.5,
    whole: 'planter',
    crack: 3,
    hold: 1,
    pieces: [
      piece('side', 0, 0.14, 0.128),
      piece('side', 0, 0.14, -0.128),
      piece('end', -0.338, 0.14, 0),
      piece('end', 0.338, 0.14, 0),
      piece('soil', 0, 0.16, 0),
      piece('tuft', -0.2, 0.34, 0),
      piece('tuft', 0.01, 0.36, 0),
      piece('tuft', 0.21, 0.34, 0),
    ],
  },
  hay: {
    foot: [0.31, 0.18],
    h: 0.4,
    whole: 'hay',
    crack: 6.2,
    hold: 0.9,
    pieces: [piece('wisp', -0.205, 0.2, 0), piece('wisp', 0, 0.2, 0), piece('wisp', 0.205, 0.2, 0)],
  },
  sandbags: {
    foot: [0.46, 0.11],
    h: 0.36,
    crack: 0,
    hold: 0.8,
    pieces: [
      ...[-0.31, 0, 0.31].map((x, k) => piece('bag', x, 0.06, 0, about.y((k - 1) * 0.07))),
      ...[-0.155, 0.155].map(x => piece('bag', x, 0.178, 0, about.y(x * 0.5))),
      ...[-0.1, 0.2].map(x => piece('bag', x, 0.296, 0, about.y(-x * 0.6))),
    ],
  },
  sign: {
    foot: [0.45, 0.03],
    h: 0.7,
    crack: 3.6,
    hold: 0.8,
    sway: 26,
    pieces: [
      piece('board', 0, 0.53, 0.026),
      piece('post', -0.3, 0.35, 0),
      piece('post', 0.3, 0.35, 0),
    ],
  },
  flag: { foot: [0.03, 0.03], h: 1.25, whole: 'flag', crack: 7.4, hold: 0, sway: 13 },
  lantern: {
    foot: [0.13, 0.13],
    h: 1.1,
    crack: 1.6,
    hold: 0.9,
    sway: 9,
    pieces: [piece('stand', 0, 0.55, 0), piece('lamp', 0.2, 0.83, 0)],
  },
  bush: {
    foot: [0.27, 0.27],
    h: 0.5,
    crack: 1e9,
    hold: 0,
    drag: 0.12,
    sway: 11,
    mass: 2,
    of: 'leaf',
  },
  tree: { foot: [0.17, 0.17], h: 1.4, whole: 'tree', crack: 2.2, hold: 1, sway: 15 },
  leaves: { foot: [0.38, 0.38], h: 0.12, heap: true, hold: 0, mass: 0, of: 'leaf' },
  snow: { foot: [0.4, 0.36], h: 0.26, heap: true, hold: 0, mass: 1.6, of: 'snow' },
  icicles: {
    foot: [0.3, 0.07],
    h: 0.4,
    crack: 0,
    hold: 0.4,
    pieces: [
      piece('spike', -0.16, 0.17, -0.01, about.z(0.14)),
      piece('spike', 0.03, 0.18, 0.01, about.z(-0.05)),
      piece('spike', 0.2, 0.17, -0.015, about.z(-0.17)),
      piece('shard', -0.26, 0.085, 0.015, about.z(0.3)),
      piece('shard', -0.07, 0.085, 0.045, about.x(0.24)),
      piece('shard', 0.115, 0.085, 0.045, about.x(0.3)),
      piece('shard', 0.285, 0.085, 0.01, about.z(-0.34)),
    ],
  },
  snowman: {
    foot: [0.22, 0.2],
    h: 1,
    crack: 0,
    hold: 0.9,
    pieces: [
      piece('snowL', 0, 0.21, 0),
      piece('snowM', 0, 0.55, 0),
      piece('snowS', 0, 0.8, 0),
      piece('hat', 0, 0.955, 0),
      piece('broom', 0.27, 0.42, 0, about.z(-0.16)),
    ],
  },
}
// The same sign with its arrows to the left.
KINDS.signLeft = {
  ...KINDS.sign,
  pieces: [piece('board', 0, 0.53, 0.026, about.z(Math.PI)), ...KINDS.sign.pieces.slice(1)],
}
for (const [name, k] of Object.entries(KINDS)) {
  k.name = name
  k.pieces ??= []
  // A thing without a whole body is taken apart by any hit.
  k.mass ??= k.whole ? SHAPES[k.whole].mass : k.pieces.reduce((m, p) => m + SHAPES[p.shape].mass, 0)
  k.of ??= SHAPES[k.whole ?? k.pieces[0].shape].of
  k.crack ??= 1e9
}

/** One thing on a circuit. s along the road, d from its middle, both in metres. */
export const prop = (kind, s, d, turn = 0, scale = 1) => ({ kind, s, d, turn, scale })

/** Fit a list of things to a circuit: known kinds, on the road, sorted, at most 150. */
export function tidyProps(list, track) {
  const step = v => Math.round(v * 512) / 512
  const out = []
  for (const item of list ?? []) {
    const p = Array.isArray(item) ? prop(...item) : item
    const kind = KINDS[p?.kind]
    if (!kind || !Number.isFinite(p.s) || !Number.isFinite(p.d)) continue
    const s = ((p.s % track.length) + track.length) % track.length
    out.push({
      kind: p.kind,
      s: step(s),
      d: step(p.d),
      turn: step(Number.isFinite(p.turn) ? p.turn : 0),
      scale: step(Math.max(0.6, Math.min(1.6, p.scale || 1))),
    })
  }
  out.sort((a, b) => a.s - b.s || a.d - b.d)
  return out.slice(0, 150)
}

// ---- where they stand ----
// What fits a place: [at corners, along the road, wall on the outside, across a short cut]
const SETS = {
  town: ['cone cone crate planter', 'planter parcels bin bush sign leaves', 'barrier hay', 'fence'],
  park: ['planter bush crate leaves', 'bush leaves fence tree lantern bin', 'hay fence', 'fence'],
  pier: ['crate cone flag', 'crate parcels drum flag bin lantern', 'barrier crate', 'fence'],
  beach: ['sandbags crate flag', 'crate drum flag fence sandbags', 'sandbags hay', 'fence'],
  pit: ['cone drum cone sandbags', 'drum pallet sign cone sandbags', 'barrier sandbags', 'barrier'],
  wood: ['bush leaves fence hay', 'bush leaves fence lantern crate hay', 'hay fence', 'fence'],
  frost: [
    'snow crate cone icicles',
    'snow icicles crate lantern gifts snowman',
    'hay barrier',
    'snow',
  ],
  dock: ['drum cone pallet crate', 'pallet drum parcels crate sign cone', 'barrier drum', 'pallet'],
  market: [
    'fruit crate lantern bin',
    'fruit parcels lantern crate bin gifts',
    'barrier crate',
    'fence',
  ],
}
const THEME = {
  sails: 'town',
  glass: 'town',
  park: 'park',
  pier: 'pier',
  beach: 'beach',
  pit: 'pit',
  cliff: 'wood',
  forest: 'wood',
  fern: 'wood',
  ice: 'frost',
  lights: 'frost',
  slush: 'frost',
  fair: 'frost',
  dock: 'dock',
  tunnel: 'dock',
  market: 'market',
}

const apart = (a, b, length) => {
  const d = Math.abs(a - b) % length
  return Math.min(d, length - d)
}

/** The things of a circuit: its own list and, if it does not forbid them, the usual ones. */
export function yardOf(track) {
  const own = track.props ?? []
  // The circuits of the game get groups between the things of their notes and the arrows.
  if (track.plan?.fill) {
    const list = tidyProps([...own, ...arrows(track, own)], track)
    return tidyProps([...list, ...fill(track, list)], track)
  }
  const all = track.autoProps === false ? own : [...own, ...autoProps(track)]
  return tidyProps([...all, ...arrows(track, all)], track)
}

/**
 * Small arrows on the outer edge of the bends that need a brake, two at a bend. They
 * break like everything else. None stands where a driver goes, in an element of the
 * road or behind a jump.
 */
export function arrows(track, all = []) {
  // On the circuit of a player stands only what the player put there.
  if (!track.shapes || track.id > 50) return []
  const list = []
  const ways = prepare(track)
  const [foot] = KINDS.sign.foot
  for (const b of marked(track)) {
    const kind = b.way > 0 ? 'sign' : 'signLeft'
    let put = 0
    for (let s = b.s - 1; s < b.to + 1 && put < 2; s += 0.5) {
      const at = track.sample(s)
      // It looks at those who come, half along the edge.
      const d = -b.way * (at.width - foot * 0.92 - 0.05)
      const busy =
        track.shapes.some(l => {
          const q = s - l.s - Math.round((s - l.s - l.length / 2) / track.length) * track.length
          return q > -1.5 && q < l.length + (l.flights?.length || l.air?.length ? 9 : 1)
        }) ||
        (track.boosts ?? []).some(o => apart(o.s, s, track.length) < 2) ||
        [...all, ...list].some(p => {
          const o = Array.isArray(p) ? { s: p[1], d: p[2] } : p
          return apart(o.s, s, track.length) < 1.9 && Math.abs(o.d - d) < 1.1
        }) ||
        track.goods?.some?.(o => apart(o.s, s, track.length) < 1.2 && Math.abs(o.d - d) < 1) ||
        ways.some(w =>
          [-1, 0, 1].some(k => {
            const r = Math.floor((((s + k) % track.length) + track.length) / w.step) % w.count
            return Math.abs(w.d[r] - d) < foot + 0.7
          }),
        )
      if (busy) continue
      list.push(prop(kind, s, d, b.way * 0.35))
      put++
      s += 1.6
    }
  }
  return list
}

/**
 * Things for a circuit without a list of its own. They stand on the inside of
 * the corners, along the edge and on short cuts: where a greedy driver goes.
 * The middle of the road stays free.
 */
export function autoProps(track) {
  const roll = dice((track.id | 0) * 9176 + 4051)
  const words = SETS[THEME[track.theme] ?? (track.region === 3 ? 'frost' : 'town')].map(w =>
    w.split(' '),
  )
  // Light things of this place. They may stand further in: they cost next to nothing.
  const easy = [...new Set(words.flat())].filter(k => {
    const { mass, hold, foot } = KINDS[k]
    return mass * hold < 2 && foot[0] < 0.45
  })
  const pick = list => list[Math.floor(roll() * list.length) % list.length]
  const { length, nodes, step } = track
  const list = []
  const busy = []
  const keep = (s, r) => busy.push({ s, r })
  keep(0, 6.5)
  for (const b of track.boosts ?? []) keep(b.s, 2.6)
  for (const f of track.features ?? [])
    if (f.type !== 'tunnel' && f.type !== 'cut') keep(f.s, (f.length ?? 4) / 2 + 1.2)
  for (const p of own(track)) keep(p.s, 1.6)
  // Shopping stands at the edge as well. Leave it alone.
  const goods = layout(track, { cells: true, nuts: true })
  const free = (s, d, r) =>
    busy.every(b => apart(s, b.s, length) > b.r + r) &&
    goods.every(g => apart(s, g.s, length) > 0.9 + r || Math.abs(g.d - d) > 0.75) &&
    list.every(p => apart(s, p.s, length) > r + reach(p) || Math.abs(p.d - d) > 0.9)
  const reach = p => KINDS[p.kind].foot[1] * p.scale + Math.abs(Math.sin(p.turn)) * 0.3
  // Put a thing at the edge: `gap` metres between it and the end of the road.
  const put = (kind, s, side, gap, turn = 0, scale = 1) => {
    s = ((s % length) + length) % length
    const [w, l] = KINDS[kind].foot
    const across = (Math.abs(Math.cos(turn)) * w + Math.abs(Math.sin(turn)) * l) * scale
    const along = (Math.abs(Math.sin(turn)) * w + Math.abs(Math.cos(turn)) * l) * scale
    const at = track.sample(s)
    const d = side * (at.width - across - gap)
    if (Math.abs(d) - across < 1.05 || !free(s, d, along + 0.04)) return false
    list.push({ kind, s, d, turn, scale })
    return true
  }
  const size = () => 0.9 + roll() * 0.25
  // Rows look along the wall, single things look at the driver.
  const row = (kind, s, side, count) => {
    const [w, l] = KINDS[kind].foot
    const long = w > 0.3 && kind !== 'planter'
    const pitch = (long ? w : Math.max(w, l)) * 2 + (kind === 'cone' ? 0.62 : 0.12)
    for (let k = 0; k < count; k++)
      put(
        kind,
        s + (k - (count - 1) / 2) * pitch,
        side,
        0.05 + roll() * 0.05,
        long ? (Math.PI / 2) * side : 0,
      )
  }

  // On open ice cones mark the lane. They used to be part of the ground (places/smash.mjs).
  if (track.theme === 'ice')
    for (let s = 4.4; s < length - 3; s += 4.2)
      for (const side of [-1, 1]) put('cone', s, side, 0.05 + roll() * 0.05)

  // Corners: a small group at the inside, a wall of soft things where one flies out.
  let last = -1e9
  const n = nodes.length
  const width = Math.max(1, Math.round(2.2 / step))
  for (let i = 0; i < n; i++) {
    const c = Math.abs(nodes[i].curve || 0)
    if (c < 0.075 || i * step - last < 7) continue
    let top = true
    for (let k = -width; k <= width && top; k++)
      if (Math.abs(nodes[(i + k + n) % n].curve || 0) > c) top = false
    if (!top) continue
    last = i * step
    const inside = Math.sign(nodes[i].curve)
    const kind = pick(words[0])
    if (kind === 'cone') row('cone', last, inside, 4)
    else {
      put(kind, last - 0.7, inside, 0.04, (roll() - 0.5) * 0.5, size())
      put(pick(words[0]), last + 0.5, inside, 0.06, (roll() - 0.5) * 0.5, size())
    }
    // The tightest line costs a light thing: it stands where the inner wheels run.
    put(pick(easy), last + 1.5 + roll() * 0.6, inside, 0.26 + roll() * 0.2, roll() - 0.5)
    put(pick(easy), last - 3.4 - roll() * 1.8, -inside, 0.1 + roll() * 0.25, roll() - 0.5)
    // Arrows show the way at the outside and look at those who come.
    if (words[1].includes('sign') && roll() < 0.7)
      put(inside > 0 ? 'sign' : 'signLeft', last - 0.4, -inside, 0.05, -inside * 0.4)
    if (roll() < 0.8) row(pick(words[2]), last + 3.4, -inside, 2 + Math.floor(roll() * 2))
  }
  // A short cut is open to those who pay with a fence.
  for (const f of track.features ?? [])
    if (f.type === 'cut' && f.side) {
      const at = track.sample(f.s).width
      const kind = pick(words[3])
      for (const k of [0, 1]) {
        const d = f.side * (at - KINDS[kind].foot[0] * (1 + 2 * k) - 0.06 - k * 0.04)
        if (free(f.s, d, 0.2)) list.push({ kind, s: f.s, d, turn: 0, scale: 1 })
      }
    }
  // Along the road: something every few metres, now left, now right.
  let hand = roll() < 0.5 ? -1 : 1
  for (let s = 8 + roll() * 3; s < length - 6; s += 3 + roll() * 3.6) {
    const word = pick(words[1])
    // Signs stand in the corners only.
    const kind = word === 'sign' ? pick(easy) : word
    const turn =
      kind === 'fence' ? (Math.PI / 2) * hand + (roll() - 0.5) * 0.24 : (roll() - 0.5) * 0.7
    const near = easy.includes(kind) ? 0.12 + roll() * 0.3 : 0.03 + roll() * 0.1
    put(kind, s, hand, near, turn, KINDS[kind].whole === 'fence' ? 1 : size())
    if (roll() < 0.64) hand = -hand
  }
  return list.slice(0, 150)
}
const own = track => (track.props ?? []).map(p => (Array.isArray(p) ? prop(...p) : p))
