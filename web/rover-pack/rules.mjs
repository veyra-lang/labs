// What the areas of the pack add to a race. The page, the server and the check
// of records all load this file, so nothing in here may need a browser, and the
// same description must give the same race everywhere.
//
// Whoever changes how a rover drives adds it here and raises RULES in arena.mjs:
//
//   FIELDS.build = { tidy, old }          one more field of a loadout
//   PLAYERS.push(p => ({ chassis }))      what the simulation needs to know of it
//   LAYERS.push((bare, track, desc) => ({ specs }))      more options for tuned()
//   ROADS.push((bare, track, desc) => race)      things that move on the circuit
//   WRAPS.survival = (bare, track, desc) => race         a rule around the simulation
//   SAME.build = track => build           the parts of a room with equal parts
//   RIVALS.push((loadout, { k, seed, ... }) => loadout)      dress the bots
import { FIELDS, LAYERS, PLAYERS, RIVALS, ROADS, SAME, WRAPS } from './arena.mjs'
import { live } from './course/live.mjs'
import { FLIERS, fitOf, sparesOf } from './damage.mjs'
import { rival as pennant, tidy as flag } from './flag.mjs'
import { weatherOf } from './forecast.mjs'
import { chassis, kindOf, mounts, rivalKinds } from './kinds.mjs'
import { KINDS, yardOf } from './props.mjs'
import { withoutModule } from './modules.mjs'
import { trimRace } from './match-trim.mjs'
import { layout } from './race.mjs'
import { author, rivals } from './rivals.mjs'
import { nearest } from './shop.mjs'
import { survival, unswept } from './survival/rule.mjs'
import { outfit, tidy } from './upgrades.mjs'
import { tidy as marks, wreck } from './wreck.mjs'

/** Something about a circuit that is worked out once. */
const once = make => {
  const kept = new WeakMap()
  return track => {
    if (!kept.has(track)) kept.set(track, make(track))
    return kept.get(track)
  }
}

// ---- the garage: upgrades of the rover that is driven ----
FIELDS.build = { tidy, old: (build, out) => Object.assign(out, nearest(tidy(build))) }
LAYERS.push((race, track, { players, mode, modules, ranked, trims }) => {
  const setup = mode === 'race' && ranked === true && Array.isArray(trims) ? trims : null
  const apply = mode === 'bots' || (mode === 'race' && modules === true && (!ranked || !!setup))
  const specs = outfit(
    race,
    players.map(p => (apply ? p?.build : withoutModule(p?.build)) ?? null),
    players.map(kindOf),
  )
  return { specs: trimRace(race, specs, setup) }
})
const good = once(author)
SAME.build = good
RIVALS.push((loadout, { skill, k, seed, track, mine, grid }) => {
  if (!track) return loadout
  grid.kits ??= rivals(grid.count, skill, seed, mine?.build ?? good(track), track)
  grid.bodies ??= rivalKinds(grid.count, seed, mine)
  const build = grid.kits[k - 1]
  return { ...loadout, ...nearest(build), ...grid.bodies[k - 1], build }
})

// ---- kinds of rovers ----
FIELDS.kind = { tidy: kind => kindOf({ kind }) }
PLAYERS.push(p => ({ chassis: chassis(p) }))

// ---- the pennant: only a look ----
FIELDS.flag = { tidy: flag }
RIVALS.push((loadout, { k, seed }) => ({ ...loadout, flag: pennant(k, seed) }))

// ---- things on the road, dents and lost parts ----
FIELDS.damage = { tidy: marks }
const whole = once(yardOf)
const kept = once(track =>
  unswept(whole(track), track, p => Math.max(...KINDS[p.kind].foot) * p.scale),
)
/**
 * The things on a circuit: from its plan, else placed by rule. A road that closes
 * in has only those that its barriers do not meet.
 */
export const things = (track, rule) => (rule === 'survival' ? kept : whole)(track)
/** `sound`: a run against the clock starts mechanically whole. */
export function harm(track, players, sound, rule) {
  return {
    wreck,
    props: things(track, rule),
    damage: true,
    worn: players.map(p => p?.damage ?? null),
    sound,
    parts: players.map(p => sparesOf(p?.build)),
    up: players.map(p => mounts(p).up ?? 0),
    bare: players.map(p => fitOf(mounts(p)).flatMap((at, k) => (at ? [] : [FLIERS[k].name]))),
  }
}
LAYERS.push((race, track, { players, mode, rule }) =>
  harm(track, players, mode !== 'race' && mode !== 'bots', rule),
)

// ---- rain, snow and wind ----
const skies = once(() => new Map())
/** The weather of a race. The same object for the same race, for it is much work. */
export function weather(track, { seed, laps, mode, sky, plan, weatherSeed }) {
  // A circuit of a player has the weather that its author chose, or none.
  if (plan && !plan.weather) return null
  const as = plan
    ? { seed: 1, laps, kind: plan.weather, mode: 'build' }
    : {
        seed: mode === 'bots' ? weatherSeed : mode === 'race' ? seed : 0,
        laps,
        sky,
        mode: mode === 'race' || mode === 'bots' ? 'race' : 'trial',
      }
  const key = JSON.stringify(as)
  const all = skies(track)
  if (!all.has(key)) {
    if (all.size > 3) all.delete(all.keys().next().value)
    all.set(key, weatherOf(track, as))
  }
  return all.get(key)
}
LAYERS.push((race, track, desc) => ({ weather: weather(track, desc) }))

// ---- things that move on a circuit ----
ROADS.push((race, track, { skill, seed }) =>
  track.shapes ? live(race, track, { skill, seed }) : race,
)

// ---- survival: the road closes in and the last rover of each lap is out ----
WRAPS.survival = survival
LAYERS.push(({ survival: rule }, track, desc) =>
  rule ? { items: rule.goods(layout(track, desc.items ?? {})) } : {},
)

export { FIELDS, LAYERS, PLAYERS, RIVALS, ROADS, SAME, WRAPS }
