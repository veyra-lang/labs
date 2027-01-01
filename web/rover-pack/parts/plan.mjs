import { openings } from './cradle.mjs'
import { guardCeiling } from './belt-shield.mjs'

// Who stands where. The lid and the tail are small and everybody wants them: an
// engine, bottles, pipes, a scoop, a wing, a cage. No part looks at the others;
// all of them ask here. So a rule stands in one place and holds on every kind.
//
// Along the lid, from the front: scoop, engine, then the back edge with the number
// plate and the feet of the wing. Beside the engine: bottles outside, pipes inside.
// All numbers are metres in the frame of the rover, half widths where it says so.

// How far an engine reaches to the front and to the back of its middle, in its own size.
const REACH = {
  petrol: [0.128, 0.132],
  diesel: [0.136, 0.137],
  v8: [0.136, 0.142],
  v6: [0.111, 0.11],
  v10: [0.127, 0.128],
  v12: [0.134, 0.137],
  motors: [0.112, 0.128],
  motor: [0.082, 0.13],
}
// The top of an engine, where a blower or a scoop can stand.
const TOPS = {
  petrol: 0.084,
  diesel: 0.111,
  v8: 0.058,
  v6: 0.082,
  v10: 0.082,
  v12: 0.082,
  motors: 0.066,
  motor: 0.128,
}
const SCOOP = 0.126 // how long the scoop is

export function plan(build, p) {
  const how = places(build, p)
  return Object.assign(how, openings(how, build, p))
}
function places(build, p) {
  const { lid: l, roof: k, hull, free, mast, pennant, wheel, axles, middle } = p
  const on = build.turbine > 0
  const tank = on ? build.tank : 0
  const intake = on ? build.intake : 0
  const burns = build.engine !== 'electric'
  const block = burns ? build.engine : ['', '', 'motors', 'motor'][build.stage]
  const scoop = intake > 0 && intake < 4
  const blown = intake >= 4
  const lip = build.wing === 1
  const wing = build.wing > 1 ? build.wing : 0

  // ---- along the lid ----
  // The number plate leaves its place in the middle as soon as something wants it.
  const moved = !!(block || wing || blown || scoop || tank || lip)
  const plate = moved ? l.z1 - (lip ? 0.07 : 0.026) : null
  // Some kinds have something tall behind the lid: the wing stays in front of it.
  const chord = [0, 0, 0.082, 0.095, 0.118][wing] * k
  const stop = mast.r && mast.z > l.z1 ? mast.z - mast.r - 0.012 : 9
  const wingZ = Math.min(l.z1 - 0.03, stop - chord * (wing > 2 ? 1.04 : 0.72))
  const nose = wing ? wingZ - chord * 0.35 : 9
  // What stands in the middle, or lies across, ends in front of the plate and of
  // the feet of the wing.
  const rear = wing ? wingZ - (k < 0.9 || tank ? 0.036 : 0.026) : l.z1 - (lip ? 0.094 : 0.048)
  const [front, back] = REACH[block] ?? (blown ? [0.12, 0.1] : [0, 0])
  const usual = l.z0 + (l.z1 - l.z0) * 0.55
  let engine = Math.min(usual, rear - back * k)
  // No room for a scoop in front of the engine: it stands on top of it.
  const perched =
    scoop &&
    !!block &&
    (block === 'motors' ? rear - free < 0.33 * k : engine - front * k - free < SCOOP * k)
  const top = block
    ? (TOPS[block] + (build.engine === 'v8' && build.stage >= 2 ? 0.012 : 0)) * k
    : 0
  // Two motors with whatever room there is. A blower or a scoop wants them close together.
  const start = scoop && !perched ? free + SCOOP * k : l.z0 + 0.012
  const apart =
    blown || perched ? 0.12 * k : Math.max(0.105 * k, Math.min(0.24 * k, rear - start - 0.092 * k))
  if (block === 'motors') engine = rear - 0.056 * k - apart / 2

  // ---- the sides ----
  const aside = !!pennant && Math.abs(pennant[0]) > hull.w * 0.8
  const [px, py, pz] = pennant ?? []
  // Where wide arches are highest, and the middle of a pod turbine above them.
  const gap = Math.min(...axles.slice(1).map((v, i) => v - axles[i]))
  const round = Math.min(wheel.r + 0.036, gap / 2 - 0.002)
  // The arches are bolted to the body, so they stay there when long springs lift it.
  const flare = { r: round, y: Math.max(wheel.y + 0.022, p.arch.y + 0.011 - round) }
  const belts = build.tire === 'tracks' || !!p.track
  const shield = belts && build.kit >= 2 ? guardCeiling(p) : 0
  const hump = shield || (build.kit >= 3 ? flare.y + 0.0065 + round : 0)
  const pod = Math.max(middle + 0.017, hump + 0.05 * p.back)

  // ---- beside the engine ----
  // Bottles lie across the lid as long as nothing stands in the middle.
  const beside = tank >= 4 || (tank > 0 && !!(block || blown))
  const count = tank >= 4 ? 3 : 1
  const r = (count > 1 ? 0.0215 : 0.0245) * k
  const wide = count > 1 ? r * 2.06 : r
  // The rounded shoulder of a lid carries them too, but nothing hangs over the side.
  // On a lid that climbs they lean and the engine does not, so they keep away from it.
  const lean = Math.abs(p.onLid(engine).lean) > 0.05 ? 0.013 * k : 0
  const rack = Math.min(0.17 * k + lean, hull.w - 0.012 - wide)
  const inner = beside ? rack - wide - 0.003 : l.w
  // The feet of the wing stand between the plate and what lies beside it.
  const feet = Math.min(0.128 * k, l.w * 0.68)
  const pipes = build.engine === 'petrol' && !beside
  const foot = beside || pipes || feet - 0.017 < 0.066 ? 0.08 : feet

  // ---- pipes ----
  // up: they rise in front of the bottles and blow over them.
  const v8 = build.engine === 'v8'
  const caged = build.frame >= 4
  const up =
    burns &&
    (beside ||
      (v8 && build.stage < 3 && caged) ||
      // Its side pipes want the shoulder of the body: not with fat pipes of air there,
      // and not with the mast of the pennant.
      (v8 && build.stage % 3 > 0 && (intake >= 3 || (aside && pz > engine - 0.09 * k))) ||
      // The short ones blow over the shoulder, if the pipes of air lie low enough.
      (v8 && !build.stage && intake >= 3 && p.onLid(engine).y < hull.y1 + 0.056))
  // steep: the open pipes of the V8 stay inside of a cage.
  const steep = beside || caged || nose < engine + 0.2 * k
  const wall = mast.r && mast.z > l.z1 ? mast.r + 0.025 * k : 0
  const cagey = caged ? 0.012 : 0
  const edge = Math.max(wall, Math.min(0.176 * k, l.w - 0.02) - cagey)

  // ---- the cage: front hoop, the feet between, back hoop ----
  const a = Math.max(l.z0 + 0.012, free) + 0.008
  const b = Math.max(
    a + 0.12,
    Math.min(l.z1 - 0.014 - 0.07 * k, nose - 0.018),
    block || blown ? engine + (block ? 0.13 : 0.106) * k : -9,
  )

  return {
    hoops: [a, (a + b) / 2, b],
    burns,
    block,
    scoop,
    blown,
    perched,
    plate,
    rear,
    engine,
    top,
    apart,
    beside,
    count,
    rack,
    inner,
    foot,
    up,
    caged,
    steep,
    edge,
    wingZ,
    wingNose: nose,
    chord,
    // Bottles across the lid: the middle of the last one.
    across: rear - 0.03 * k - (wing === 4 ? 0.022 : 0),
    // The front end of what lies across.
    clear:
      tank && !beside ? rear - (tank > 1 ? 0.115 : 0.063) * k - (wing === 4 ? 0.022 : 0) : rear,
    lip: Math.min(l.w * 0.92, beside ? inner - 0.008 : pipes ? edge - 0.0235 * k : 9),
    cage: Math.min(hull.w - 0.01, l.w + 0.054),
    // Pipes of air and batteries leave room for the mast of the pennant at the side.
    pole: aside ? { side: Math.sign(px), x: Math.abs(px), y: py, z: pz } : null,
    flare,
    shield,
    hump,
    pod,
    // The big turbines take the whole tail.
    crowd: build.turbine >= 4,
    many: build.turbine >= 2,
    pods: build.turbine >= 5,
    ducts: intake >= 2,
    ram: intake >= 3,
    battery: !burns && build.stage > 0,
    armour: build.kit >= 4,
    arches: build.kit >= 3,
    skirts: build.kit >= 2,
    cooler: build.engine === 'diesel' && build.stage >= 2,
    belts,
    canards: wing === 4,
  }
}
