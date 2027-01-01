// The one write path for a linked career. A message can buy an item by key
// or present a replay. It can never set a price, grant a win or upload XP.
import {
  addVehicle,
  completed,
  discount,
  ROVER_PRICE,
  renameVehicle,
} from '../../rover-pack/collection.mjs'
import { buy, cost, has, shelf } from '../../rover-pack/shop.mjs'
import { KINDS } from '../../rover-pack/kinds.mjs'
import { moduleOf, needsTurbo, unlockModules } from '../../rover-pack/modules.mjs'
import { CLOSE } from '../../rover-pack/drama.mjs'
import { MEDALS, ms } from '../../rover-pack/attack.mjs'
import { MAX_ROVERS } from '../../rover-pack/sim/rover.mjs'
import { MOST } from '../../rover-pack/arena.mjs'
import { HZ, LIMIT } from '../../rover-pack/wire.mjs'
import { daily, RACES } from '../../rover-pack/calendar.mjs'
import { award, xpOf } from '../../rover-pack/achievements.mjs'
import { PARTS, open as ownsFlag, tidy as pennant } from '../../rover-pack/flag.mjs'
import { wounds } from '../../rover-pack/repair.mjs'
import {
  GLOWS,
  HORNS,
  TRAILS,
  coinPay,
  placePay,
  settle,
  unlocked,
  work,
} from '../../rover-pack/driver.mjs'
import { LINES, ENGINES } from '../../rover-pack/upgrades.mjs'
import { regionOf, COURSE_COUNT, maxLaps } from '../../rover-pack/course/catalog.mjs'
import {
  appearance,
  equal,
  readCareer,
  plain,
  assertData,
  MAX_CREDITS,
  cleanDamage as marks,
} from '../../rover-pack/progress/model.mjs'
const goods = new Set(['tires', ...ENGINES.map(e => e.id), ...LINES.map(l => l.id)].flatMap(shelf))
const flags = new Map(
  Object.entries(PARTS).flatMap(([key, options]) =>
    options.filter(item => item.price).map(item => [key + ':' + item.id, item]),
  ),
)
const facts = state => ({
  circuits: COURSE_COUNT,
  region: regionOf,
  kinds: KINDS.length,
  full: completed(state.garage),
})
const reject = why => ({ ok: false, why })
const paid = spent => ({ ok: true, spent })

// Reuse the actual price schedule and prerequisites, including the discount
// for a part mounted on a different example of the same model.
export function purchase(state, op, today) {
  if (!plain(op)) return reject('action')
  const { garage: all, book } = state
  const { id, key } = op
  if (typeof id !== 'string') return reject('vehicle')
  const g = Object.hasOwn(all.fleet, id) && all.fleet[id]
  let price
  if (op.type === 'rover') {
    if (!KINDS.some(k => k.id === op.kind)) return reject('vehicle')
    if (g) return reject('occupied')
    if (state.credits < ROVER_PRICE) return reject('funds')
    // A conflicting offline purchase must not attach to a different instance.
    const trial = { ...all, fleet: { ...all.fleet } }
    if (addVehicle(trial, op.kind) !== id) return reject('occupied')
    state.garage = trial
    price = ROVER_PRICE
  } else if (!g) return reject('vehicle')
  else if (op.type === 'part') {
    if (!goods.has(key)) return reject('part')
    if (has(g, key)) return paid(0)
    price = buy(g, key, state.credits, k => discount({ ...all, current: id }, k))
    if (!price) return reject('funds')
    for (const a of award(book, facts(state), today)) book.xp += xpOf(a)
  } else if (op.type === 'module') {
    const m = moduleOf(key)
    if (!m?.price) return reject('module')
    if (g.modules[key]) return paid(0)
    price = cost(
      m.price,
      Object.values(all.fleet).some(car => car.modules[key]),
    )
    if (state.credits < price) return reject('funds')
    g.modules[key] = book.modules[key] = true
    g.build.module = key
  } else if (op.type === 'flag') {
    const item = flags.get(key)
    if (!item) return reject('flag')
    if (book.flags[key]) return paid(0)
    price = item.price
    if (state.credits < price) return reject('funds')
    book.flags[key] = 1
  } else if (op.type === 'repair') {
    const before = marks(op.damage)
    if (op.damage != null && !equal(before, op.damage)) return reject('damage')
    const current = marks(g.damage)
    // A repair might have arrived from another device. No charge for an
    // already whole rover, and no repair above the price the driver saw.
    price = wounds(current).credits
    if (!equal(current, before) && price > wounds(before).credits) return reject('changed')
    if (!current && before) return paid(0)
    if (state.credits < price) return reject('funds')
    delete g.damage
    delete g.wear
  } else return reject('action')
  state.credits -= price
  return paid(price)
}

// When two equally priced sets of damage arrive, keep the existing one
// unless the new result includes all of it.
function worsens(previous, next) {
  if (!previous) return true
  if (!next || wounds(next).credits < wounds(previous).credits) return false
  if (previous.lost.some(x => !next.lost.includes(x))) return false
  if (previous.bent.some((n, k) => n > next.bent[k])) return false
  if (previous.loose?.some((n, k) => n > (next.loose?.[k] ?? 0))) return false
  return previous.hits.every(hit => next.hits.some(other => equal(hit, other)))
}

const styleItems = { glow: GLOWS, trail: TRAILS, horn: HORNS }
export function customize(state, patch) {
  if (!plain(patch)) return false
  try {
    assertData(patch)
  } catch {
    return false
  }
  // The entire patch commits together. A valid first key must not escape
  // when a later key names an unowned item or an invalid instance.
  const original = appearance(state.garage)
  const garage = structuredClone(state.garage)
  const { fleet } = garage
  const names = []
  for (const [key, v] of Object.entries(patch)) {
    if (!Object.hasOwn(original, key)) return false
    if (key === 'current') {
      if (typeof v !== 'string' || !Object.hasOwn(fleet, v)) return false
      garage.current = v
      garage.kind = fleet[v].kind
      if (v !== original.current) fleet[v].used = Date.now()
      continue
    }
    const [id, prop, part] = key.split('/')
    const g = fleet[id]
    if (prop === 'name') {
      if (typeof v !== 'string') return false
      g.name = v
      names.push(id)
    } else if (prop === 'build') {
      if (part === 'engine') {
        if (!Array.isArray(v) || v.length !== 2) return false
        ;[g.build.engine, g.build.stage] = v
      } else if (part === 'module' && v === null) delete g.build.module
      else g.build[part] = v
    } else if (prop === 'skin') {
      if (!Number.isInteger(v) || v < 0 || v > 7) return false
      g.skin = v
    } else if (prop === 'damage') {
      // Only a simulated collision or a paid repair can change this field.
      if (!equal(original[key], v)) return false
    } else if (prop === 'wear' || prop === 'art') {
      if (v == null) delete g[prop]
      else g[prop] = v
    } else if (prop === 'looks') {
      if (!plain(v)) return false
      for (const [k, items] of Object.entries(styleItems)) {
        const look = items.find(x => x.id === v[k])
        if (!look || (g.looks[k] !== v[k] && !unlocked(state.book, look))) return false
      }
      g.looks = v
    } else if (prop === 'flag') {
      const next = pennant(v)
      for (const [k, option] of Object.entries(next ?? {}))
        // Match the pennant desk: an old saved rover can keep the shape
        // already worn while changing its colour, even before flag receipts.
        if (
          g.flag?.[k] !== option &&
          !ownsFlag(k, option, state.book.flags, prize => !!state.book.stickers[prize])
        )
          return false
      if (next) g.flag = next
      else delete g.flag
    } else return false
  }
  // Two offline rovers can swap names through a temporary third name.
  // Check duplicates only once all final labels are in place.
  for (const id of names) if (!renameVehicle(garage, id, fleet[id].name)) return false
  const clean = readCareer({ ...state, garage })
  const after = appearance(clean.garage)
  // Validate all changed keys (including dependent tank and intake) after
  // the game's normal garage reader has enforced purchases and prerequisites.
  for (const [k, v] of Object.entries(patch)) if (!equal(after[k], v)) return false
  for (const [id, g] of Object.entries(clean.garage.fleet)) {
    const m = moduleOf(g.build.module)
    if (m && needsTurbo(m) && !g.build.turbine && state.garage.fleet[id].build.module !== m.id)
      return false
  }
  state.garage = clean.garage
  return true
}

const whole = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
const modelIDs = new Set(KINDS.map(k => k.id))
// This boundary is internal. Only the verified local replay or the room's
// actual simulation can pass a run. No wire operation calls it directly.
function validRun(run, today) {
  if (!plain(run) || run.helped || !modelIDs.has(run.kind)) return false
  const { mode, track, place, field, laps, players, finished, out } = run
  if (
    !whole(track, 0, COURSE_COUNT - 1) ||
    !whole(laps, 1, maxLaps(track)) ||
    !whole(field, 1, mode === 'online' ? MOST : MAX_ROVERS) ||
    !whole(place, 1, field) ||
    !whole(players, 0, mode === 'online' ? field - 1 : 0)
  )
    return false
  if (
    !Number.isFinite(finished) ||
    finished < 0 ||
    finished > LIMIT / HZ ||
    (finished ? !!out : !whole(out, 1, laps))
  )
    return false
  if (
    !plain(run.count) ||
    !whole(run.count.cell ?? 0, 0, LIMIT) ||
    !Object.values(run.count).every(n => Number.isFinite(n) && n >= 0)
  )
    return false
  if (!Array.isArray(run.nuts) || !run.nuts.every(n => whole(n, 0, 2))) return false
  if (!Number.isFinite(run.metres) || run.metres < 0) return false
  if (run.medal != null && !MEDALS.includes(run.medal)) return false
  if (mode === 'bots') return field > 1
  if (mode === 'trial') return field === 1 && !!finished && laps === 1
  if (mode === 'online') return true
  if (mode !== 'daily' || !whole(run.day, today - 30, today)) return false
  const event = daily(run.day, COURSE_COUNT)
  return (
    track === event.track &&
    laps === event.laps &&
    field === (RACES[event.rule]?.field ?? 1) &&
    (!!finished || event.rule === 'survival')
  )
}

// A second session may have arrived while a replay waited in the worker.
// Use the new damage for its own race. Across devices keep the worse state,
// never a cheap condition claimed by a later style edit.
function returnToGarage(garage, run) {
  if (typeof run.vehicle !== 'string' || !Object.hasOwn(garage.fleet, run.vehicle)) return
  const car = garage.fleet[run.vehicle]
  if (run.wear) car.wear = run.wear
  if (!Object.hasOwn(run, 'damage')) return
  const previous = marks(car.damage),
    next = marks(run.damage)
  if (!equal(previous, marks(run.startDamage)) && previous) {
    const cost = wounds(previous).credits
    const quote = wounds(next).credits
    if (quote < cost || (quote === cost && !worsens(previous, next))) return
  }
  if (next) car.damage = next
  else delete car.damage
}

function bonus({ close, place, field, finished }) {
  if (!finished || field < 2 || !close || !Number.isFinite(close.gap) || close.gap < 0) return 0
  if (close.kind === 'pass' && close.gap < 1.5) return CLOSE.pass + (place === 1 ? CLOSE.won : 0)
  return close.kind === 'photo' && close.gap <= CLOSE.photo && place === 1 ? CLOSE.won : 0
}

export function settleRace(state, run, today) {
  if (!validRun(run, today)) return reject('race')
  const { book } = state
  const factsFor = facts(state)
  const { mode, track, place, finished } = run
  let credits = 0
  if (mode === 'bots') {
    credits = placePay(place)
    book.rivals = Math.max(
      0,
      Math.min(2, book.rivals + (place === 1 ? 0.25 : place <= 3 ? 0.05 : -0.2)),
    )
  } else if (mode === 'online') {
    if (finished) credits = place === 1 ? 65 : 30
  } else if (mode === 'trial') {
    const better = !state.pace[track] || finished < state.pace[track]
    if (better) state.pace[track] = finished
    credits = better ? 55 : 15
  } else if (mode !== 'daily') return reject('mode')
  // Keep the earlier day’s actual medal and time, but never reset the
  // current day or grant its once-only streak XP and credits again.
  const challenge = mode === 'daily'
  const prior =
    challenge && run.day < book.today.day
      ? { today: book.today, tries: book.tries, triedBy: book.triedBy }
      : null
  const days = challenge && (run.day < book.days.last || book.dailyBest[run.day]) ? book.days : null
  if (days) book.days = { ...days, last: run.day }
  const reward = settle(book, run, factsFor, today)
  if (mode === 'trial' && reward.entry?.best && run.splits?.length) {
    state.sections ??= {}
    state.sections[track] = { time: ms(finished), splits: run.splits.slice() }
  }
  if (days) book.days = days
  if (prior) Object.assign(book, prior)
  const goal = work(book, run, factsFor)
  credits += goal?.credits ?? 0
  credits += finished ? coinPay(run.count.cell) : 0
  credits += bonus(run)
  for (const row of reward.payout) credits += row.credits
  returnToGarage(state.garage, run)
  unlockModules(book, COURSE_COUNT)
  credits = Math.min(credits, MAX_CREDITS - state.credits)
  state.credits += credits
  return { ok: true, earned: credits }
}
