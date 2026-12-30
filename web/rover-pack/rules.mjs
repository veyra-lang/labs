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
//   SAME.build = {...}                    the parts of a room with equal parts
//   RIVALS.push((loadout, { region, skill, k, seed }) => loadout)      dress the bots
import { LAYERS, WRAPS } from './arena.mjs'
import { layout } from './race.mjs'
import { survival } from './survival/rule.mjs'

export { FIELDS, LAYERS, PLAYERS, RIVALS, ROADS, SAME, WRAPS } from './arena.mjs'

// The road closes in and the last rover of each lap is out.
WRAPS.survival = survival
LAYERS.push(({ survival: rule }, track, desc) =>
  rule ? { items: rule.goods(layout(track, desc.items ?? {})) } : {},
)
