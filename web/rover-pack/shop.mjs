// What a player owns and what the rover wears: buying, equipping, old saves.
// No browser code. The numbers and prices are in upgrades.mjs.
//
// Every rover has a garage of its own: what is bought for one kind is not on the
// others. A part that another rover of the player has already costs half, so a
// second rover is a new goal and not the same long way again.
//
// One thing of the shop has a key: 'tires:mud', 'engine:v8:2', 'turbine:3'.
import { tidy as pennant } from './flag.mjs'
import { BELTS, ENGINES, LINES, TIRES, engine, line, plain, spec, tidy, tire } from './upgrades.mjs'

/** A garage without any part. */
export const empty = () => ({
  v: 1,
  tires: ['road'],
  engines: { electric: 0 }, // the last step of each engine
  lines: {}, // the last step of each line
  build: plain(),
})

const whole = (n, most) => (Number.isInteger(n) && n >= 0 ? Math.min(n, most) : 0)

/** Read a garage from a save. Anything strange becomes "not there". */
export function open(raw) {
  const g = empty()
  if (!raw || typeof raw !== 'object') return g
  for (const t of TIRES) if (t.price && raw.tires?.includes?.(t.id)) g.tires.push(t.id)
  for (const e of ENGINES)
    if (Number.isInteger(raw.engines?.[e.id]))
      g.engines[e.id] = whole(raw.engines[e.id], e.steps.length - 1)
  for (const l of LINES) {
    const level = whole(raw.lines?.[l.id], l.steps.length)
    if (level) g.lines[l.id] = level
  }
  g.build = wearable(g, raw.build)
  return g
}

/** A build with only things that the player owns. */
function wearable(g, raw) {
  const b = tidy(raw)
  if (!g.tires.includes(b.tire)) b.tire = 'road'
  if (!(b.engine in g.engines)) b.engine = 'electric'
  b.stage = Math.min(b.stage, g.engines[b.engine])
  for (const l of LINES) b[l.id] = Math.min(b[l.id], g.lines[l.id] ?? 0)
  return tidy(b)
}

/**
 * What the next good race pays, in the words of the button "Not enough". The
 * rule of the game for the championship: 25, 10 for each star and 30 for each
 * new star. A podium has two stars. A quick race that is won pays 65.
 */
export function payday(awards) {
  let next = 0
  while (next < 50 && awards?.[next]) next++
  const stars = 2
  return next < 50
    ? `The next podium pays ${25 + 10 * stars + 30 * stars}`
    : 'A quick race pays 65 for the win'
}

/**
 * The garage of a player who comes from the game without upgrades. Every part
 * they bought becomes one that costs at least as much today, and what was on
 * the rover stays on it. Everybody had a turbo then, so they keep a turbine.
 * The sliders are gone: they go back to the middle.
 */
export function adopt(kit = {}, owns = [], played = false) {
  const g = empty()
  const had = key => owns.includes(key)
  for (const [n, id] of [
    [1, 'mud'],
    [2, 'studs'],
    [3, 'tracks'],
  ])
    if (had('tires:' + n)) g.tires.push(id)
  const own = (id, level) => (g.lines[id] = Math.max(g.lines[id] ?? 0, level))
  const battery = had('battery:2') ? 2 : had('battery:1') ? 1 : 0
  g.engines.electric = Math.min(3, battery + (had('motor:1') ? 1 : 0))
  if (had('motor:2')) own('gears', 2)
  if (had('wing:1')) own('wing', 2)
  if (had('guard:1')) own('kit', 2)
  if (played || owns.length) own('turbine', 1)
  const wing = kit.wing && had('wing:1')
  const guard = kit.guard && had('guard:1')
  g.build = wearable(g, {
    tire: ['road', 'mud', 'studs', 'tracks'][kit.tires] ?? 'road',
    engine: 'electric',
    stage: 3,
    turbine: 1,
    gears: kit.motor === 2 ? 2 : 0,
    wing: wing ? 2 : 0,
    kit: guard ? 2 : 0,
  })
  return g
}

/** Does this garage have it? */
export function has(g, key) {
  const [group, id, step] = key.split(':')
  if (group === 'tires') return !!g?.tires.includes(id)
  if (group === 'engine') return (g?.engines[id] ?? -1) >= +step
  return (g?.lines[group] ?? 0) >= +id
}

/** How many parts were bought for a rover. */
export const count = g =>
  g
    ? g.tires.length -
      1 +
      Object.entries(g.engines).reduce((n, [id, k]) => n + k + (id === 'electric' ? 0 : 1), 0) +
      Object.values(g.lines).reduce((a, b) => a + b, 0)
    : 0

/** Every line at its last step, and one engine too. */
export const complete = g =>
  !!g &&
  LINES.every(l => g.lines[l.id] === l.steps.length) &&
  ENGINES.some(e => g.engines[e.id] === e.steps.length - 1)

/**
 * All rovers of a player: { kind, fleet: { kind: garage } }. raw: the save, or
 * nothing for somebody who comes from the game without upgrades: `first` is then
 * the garage of the default rover.
 */
const share = v => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0)
/** The dirt of a rover as the game keeps it, or null when it is clean or broken. */
function dirt(raw) {
  if (!Array.isArray(raw?.wheels) || raw.wheels.length !== 6) return null
  const wheels = raw.wheels.map(w =>
    Object.fromEntries(['mud', 'snow', 'wet', 'archMud', 'archSnow'].map(k => [k, share(w?.[k])])),
  )
  return { lid: share(raw.lid), wheels }
}
export function rovers(raw, usual, first) {
  if (!raw || typeof raw !== 'object' || !raw.fleet || typeof raw.fleet !== 'object')
    return { v: 2, kind: usual, fleet: { [usual]: first ?? empty() } }
  const fleet = {}
  for (const [kind, g] of Object.entries(raw.fleet).slice(0, 40)) {
    if (!/^[a-z]{2,16}$/.test(kind)) continue
    fleet[kind] = open(g)
    if (Number.isInteger(g?.skin) && g.skin >= 0 && g.skin < 8) fleet[kind].skin = g.skin
    if (g?.damage && typeof g.damage === 'object') fleet[kind].damage = g.damage
    if (typeof g?.art === 'string' && g.art) fleet[kind].art = g.art.slice(0, 80)
    const flag = pennant(g?.flag)
    if (flag) fleet[kind].flag = flag
    const wear = dirt(g?.wear)
    if (wear) fleet[kind].wear = wear
  }
  fleet[usual] ??= empty()
  const kind = typeof raw.kind === 'string' && Object.hasOwn(fleet, raw.kind) ? raw.kind : usual
  return { v: 2, kind, fleet }
}

/** Another rover of the player has this part, so it costs half here. */
export const known = (all, key) =>
  Object.entries(all.fleet).some(([kind, g]) => kind !== all.kind && has(g, key))
const cost = (price, half) => (half ? Math.max(5, Math.round(price / 10) * 5) : price)

/**
 * Everything about one thing of the shop, for this rover. `half(key)` says
 * whether it is sold for half the price.
 */
export function item(g, key, half = () => false) {
  const it = about(g, key)
  it.half = !it.owned && it.price > 0 && half(key)
  it.full = it.price
  it.price = cost(it.price, it.half)
  return it
}
function about(g, key) {
  const [group, id, step] = key.split(':')
  const b = g.build
  if (group === 'tires') {
    const t = tire(id)
    return {
      key,
      group,
      name: t.name,
      text: t.text,
      price: t.price,
      gain: t.gain,
      owned: g.tires.includes(t.id),
      worn: b.tire === t.id,
      first: null,
      build: { ...b, tire: t.id },
    }
  }
  if (group === 'engine') {
    const e = engine(id)
    const stage = whole(+step, e.steps.length - 1)
    const have = g.engines[e.id] ?? -1
    const s = e.steps[stage]
    return {
      key,
      group,
      name: s.name,
      text: stage ? s.text : e.text,
      price: s.price,
      gain: s.gain,
      owned: have >= stage,
      worn: b.engine === e.id && b.stage === stage,
      first: have < stage - 1 ? `engine:${e.id}:${have + 1}` : null,
      build: { ...b, engine: e.id, stage },
    }
  }
  const l = line(group)
  const level = whole(+id, l.steps.length)
  const have = g.lines[l.id] ?? 0
  const s = l.steps[level - 1]
  const needs = level && l.needs && !(g.lines[l.needs] > 0)
  const build = { ...b, [l.id]: level }
  // Show a tank or an intake with the turbine it is made for: the best one here.
  if (level && l.needs && !build[l.needs]) build[l.needs] = g.lines[l.needs] || 1
  // A rover without its turbine wears no tank and no intake. They come back with it.
  if (level && !b[l.id])
    for (const part of LINES) if (part.needs === l.id) build[part.id] ||= g.lines[part.id] ?? 0
  return {
    key,
    group,
    name: s?.name ?? NONE[l.id] ?? 'None',
    text: s?.text ?? l.text,
    price: s?.price ?? 0,
    gain: s?.gain ?? 0,
    owned: have >= level,
    worn: b[l.id] === level,
    first: needs ? l.needs + ':1' : have < level - 1 ? `${l.id}:${have + 1}` : null,
    build,
  }
}
/** A thing of the shop in the words of a rover: one on belts has no tires. */
export function spoken(it, belts = false) {
  const said = belts && it.group === 'tires' ? BELTS[it.key.slice(6)] : null
  return said ? { ...it, name: said[0], text: said[1] } : it
}
const NONE = {
  turbine: 'No turbine',
  tank: 'Built-in tank',
  intake: 'No intake',
  gears: 'Short gears',
  springs: 'Stock suspension',
  wing: 'No wing',
  kit: 'Bare body',
  frame: 'Steel frame',
  nose: 'Stock nose',
  shell: 'Plastic body',
  lights: 'Stock lamps',
  lidar: 'Stock sensor',
}

/**
 * What the button of a thing does: 'worn', 'equip', 'buy', 'short' (not enough
 * credits, with how many are missing) or 'first' (another step comes first).
 */
export function offer(g, key, credits, half) {
  const it = item(g, key, half)
  if (it.worn) return { act: 'worn', it }
  if (it.owned) return { act: 'equip', it }
  if (it.first) return { act: 'first', it, first: item(g, it.first, half) }
  if (it.price > credits) return { act: 'short', it, short: it.price - credits }
  return { act: 'buy', it }
}

/** Put on a thing the player owns. */
export function equip(g, key) {
  const it = item(g, key)
  if (it.owned) g.build = wearable(g, it.build)
  return it.owned
}

/** Buy a thing and put it on. Returns what it cost, or 0 when it cannot be. */
export function buy(g, key, credits, half) {
  const { act, it } = offer(g, key, credits, half)
  if (act !== 'buy') return 0
  const [group, id, step] = key.split(':')
  if (group === 'tires') g.tires.push(id)
  else if (group === 'engine') g.engines[id] = +step
  else g.lines[group] = +id
  equip(g, key)
  return it.price
}

/** The things of one shelf, in the order of the screen. */
export function shelf(id) {
  if (id === 'tires') return TIRES.map(t => 'tires:' + t.id)
  const e = ENGINES.find(e => e.id === id)
  if (e) return e.steps.map((_, k) => `engine:${id}:${k}`)
  return [0, ...line(id).steps.map(s => s.level)].map(n => `${id}:${n}`)
}

/** The cheapest thing this player could buy next. */
export function next(g, half) {
  const open = []
  for (const t of TIRES) if (!g.tires.includes(t.id)) open.push('tires:' + t.id)
  for (const e of ENGINES) {
    const have = g.engines[e.id] ?? -1
    if (have < e.steps.length - 1) open.push(`engine:${e.id}:${have + 1}`)
  }
  for (const l of LINES) {
    const have = g.lines[l.id] ?? 0
    if (have < l.steps.length && (!l.needs || g.lines[l.needs])) open.push(`${l.id}:${have + 1}`)
  }
  // A rover without a turbine gets one first.
  if (!g.lines.turbine) return item(g, 'turbine:1', half)
  return open.map(key => item(g, key, half)).sort((a, b) => a.price - b.price)[0] ?? null
}

// ---- the server that runs today ----
// It knows the original parts only: four tires, three motors with a gear
// slider, three batteries, a wing and a guard. Find the ones that come nearest.
const OLD = [
  { torque: 26.9, free: 8.98 },
  { torque: 33.8, free: 8.52 },
  { torque: 24.6, free: 10.64 },
]
export function nearest(build) {
  const b = tidy(build)
  const s = spec(b)
  const middle = (s.curve[0] + s.curve[1]) / 2
  let best = { off: Infinity }
  OLD.forEach((m, motor) => {
    for (let k = 0; k <= 10; k++) {
      const h = 0.82 + 0.036 * k
      const off =
        Math.abs(Math.log((m.free * h) / s.free)) * 2 +
        Math.abs(Math.log(m.torque / h / (s.torque * middle)))
      if (off < best.off - 1e-9) best = { off, motor, gear: k / 10 }
    }
  })
  return {
    tires: tire(b.tire).old,
    motor: best.motor,
    gear: best.gear,
    battery: s.range > 160 ? 2 : s.range > 115 ? 1 : 0,
    springs: s.springs > 0.65 ? 0.75 : 0.5,
    bias: 0.5,
    wing: b.wing > 0,
    guard: b.kit > 1,
  }
}
