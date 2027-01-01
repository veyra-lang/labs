// Public queues compare only server ratings and measured round trips.
// Vehicle choices never affect the search. Public seats never contain an owner's inventory.
import { loadout, RULES } from '../rover-pack/arena.mjs'
import { limits, PING_LIMIT, setupBy } from '../rover-pack/match-rules.mjs'
import { kindOf } from '../rover-pack/kinds.mjs'
import { weatherOf } from '../rover-pack/forecast.mjs'
import { moduleOf, needsTurbo, withoutModule } from '../rover-pack/modules.mjs'
import { suited } from '../rover-pack/rivals.mjs'
import { open, nearest } from '../rover-pack/shop.mjs'
import { TIRES, code, tidy } from '../rover-pack/upgrades.mjs'
import { project } from './rating.mjs'

// Untouched builds are always the default. Resolve by private instance,
// never by model alone. Only the owner can use a synchronized inventory.
// Offline-only drivers have no server garage: apply the same physics limits
// as Solo, without treating their local inventory as a verified account.
export function entrant(progress, owner, key, player) {
  const kit = player?.loadout
  const kind = kindOf(kit)
  if (kit?.kind !== undefined && kind !== kit.kind) return null
  let build = tidy(kit?.build)
  // Older clients omit some keys. Any level actually supplied must be
  // identical after normalization, including turbine prerequisites.
  if (
    kit?.build !== undefined &&
    (!kit.build ||
      typeof kit.build !== 'object' ||
      Array.isArray(kit.build) ||
      Object.entries(kit.build).some(
        ([key, value]) => !Object.hasOwn(build, key) || build[key] !== value,
      ))
  )
    return null
  const m = moduleOf(build.module)
  if (m && needsTurbo(m) && !build.turbine) build = withoutModule(build)
  const pick = player?.vehicle
  const head = progress?.head?.(owner)
  if (head && !progress.allowed(owner, key)) return null
  const state = head ? progress.current(owner)?.state : null
  const id = pick?.id ?? state?.garage.current ?? kind
  if (
    typeof id !== 'string' ||
    id.length > 16 ||
    !new RegExp('^' + kind + '(?:-(?:[2-9]|[1-9][0-9]))?$').test(id)
  )
    return null
  let tires,
    g = kit ?? {}
  if (head) {
    if (!state || !Object.hasOwn(state.garage.fleet, id)) return null
    g = state.garage.fleet[id]
    if (g.kind !== kind || code(open({ ...g, build }).build) !== code(build)) return null
    if (m && !(m.price ? g.modules : state.book.modules)?.[m.id]) return null
    if (code(g.build) !== code(build)) return null
    tires = g.tires
  } else {
    const local = Array.isArray(pick?.tires) ? pick.tires.slice(0, TIRES.length) : []
    tires = TIRES.filter(t => t.id === 'road' || t.id === build.tire || local.includes(t.id)).map(
      t => t.id,
    )
  }
  const { skin, flag, damage } = g
  const base = loadout({ ...nearest(build), kind, skin, build, flag, damage })
  return { base, id, tires, rev: head?.rev ?? 0 }
}
export function assignRover(seat, vehicle) {
  seat.vehicleInfo = vehicle
  seat.loadout = vehicle.base
  delete seat.setup
  delete seat.rankedKit
}
export function validRover(progress, seat) {
  const { player, identity, vehicleInfo: info } = seat
  const head = progress?.head?.(player)
  if (head?.rev === info.rev) return progress.allowed(player, identity)
  if (!info.rev && !head) return true
  const fresh = entrant(progress, player, identity, { vehicle: info, loadout: seat.loadout })
  if (!fresh || !fresh.rev) return false
  const setup = seat.setup
  assignRover(seat, fresh)
  seat.setup = setup
  return true
}

// On a real socket wait for a server-timed pong. A local deterministic harness
// has no WebSocket framing and provides its simulated delay instead.
export function latency(seat) {
  const line = seat.line
  if (!line) return null
  const ms = line.wire.latency
  return ms === undefined ? line.rtt : ms
}

export function ticket(seat, now) {
  const ping = latency(seat)
  const elapsed = now - seat.since
  const band = limits(seat.search, elapsed)
  const elo = Math.round(seat.rating)
  return {
    elo,
    ping,
    low: elo - band.elo,
    high: elo + band.elo,
    spread: band.ping,
    strict: seat.search.lowPing,
    eligible: ping !== null && (!seat.search.lowPing || ping <= PING_LIMIT),
  }
}

// All limits are bilateral. A high- and low-rated pair cannot slip past
// another player's choice just because their average happens to fit.
export function fit(a, b) {
  if (
    !a.eligible ||
    !b.eligible ||
    a.elo < b.low ||
    a.elo > b.high ||
    b.elo < a.low ||
    b.elo > a.high
  )
    return Infinity
  if ((a.strict || b.strict) && Math.max(a.ping, b.ping) > PING_LIMIT) return Infinity
  const diff = Math.abs(a.ping - b.ping)
  if (diff > Math.min(a.spread, b.spread)) return Infinity
  return Math.abs(a.elo - b.elo) / 100 + diff / 150
}

const SURFACES = [
  'Asphalt',
  'Brick',
  'Timber',
  'Sand',
  'Mud',
  'Snow',
  'Ice',
  'Wet asphalt',
  'Stone',
]
export function briefing(world, room) {
  if (room.brief) return room.brief
  const { track, laps } = room.settings
  const road = world.track({ rules: RULES, track })
  const weather = weatherOf(road, { mode: 'race', laps, seed: room.seed })
  const share = Array(9).fill(0)
  for (const node of road.nodes) share[node.surf ?? node.surface]++
  const cover = share.map((count, id) => ({ count, id })).sort((a, b) => b.count - a.count)
  const surface = cover
    .filter(s => s.count >= 0.12 * road.nodes.length)
    .slice(0, 2)
    .map(s => SURFACES[s.id])
    .join(' · ')
  const snow = share[5] + share[6] > 0.34 * road.nodes.length
  const loose = share[3] + share[4] > 0.3 * road.nodes.length
  const wet =
    weather.kinds.has('rain') || weather.kinds.has('storm') || share[7] > 0.3 * road.nodes.length
  const paved = share[0] + share[1] + share[2] + share[7] > 0.5 * road.nodes.length
  const good = suited(road)
  const special = snow ? 'winter' : loose ? 'mud' : paved && wet ? 'rain' : good[0]
  const tires = [...new Set([special, ...good])]
  const frame = loose || snow ? 'rally' : wet ? 'corners' : road.length > 320 ? 'sprint' : 'garage'
  return (room.brief = {
    surface,
    forecast: weather.text,
    tires,
    frame,
    metres: Math.round(road.length * laps),
  })
}

const current = seat => seat.setup ?? { frame: 'garage', tire: seat.loadout.build.tire }
export function rankedKit(seat) {
  const { tire } = current(seat)
  if (tire === seat.loadout.build.tire) return seat.loadout
  if (!seat.rankedKit) {
    const build = { ...seat.loadout.build, tire }
    seat.rankedKit = loadout({ ...seat.loadout, ...nearest(build), build })
  }
  return seat.rankedKit
}

export function changeKit(room, seat, choice) {
  if (!room.brief || !choice || typeof choice !== 'object' || Array.isArray(choice)) return false
  if (Object.keys(choice).some(k => k !== 'frame' && k !== 'tire')) return false
  const before = current(seat)
  const frame = choice.frame ?? before.frame
  const tire = choice.tire ?? before.tire
  if (!setupBy(frame) || !(seat.vehicleInfo.tires.includes(tire) || tire === room.brief.tires[0]))
    return false
  seat.setup = { frame, tire }
  delete seat.rankedKit
  return true
}

export function details(room, seat, rivals) {
  const data = { options: seat.search, rating: Math.round(seat.rating), ping: latency(seat) }
  if (room.brief && !room.searching) {
    const { tires, ...brief } = room.brief
    data.brief = brief
    if (room.ranked) {
      const active = room.seats.filter(s => s.line)
      const own = seat.vehicleInfo
      data.vehicle = own.id
      data.verified = !!own.rev
      data.setup = current(seat)
      data.brief.tires = tires.filter((t, i) => !i || own.tires.includes(t))
      data.brief.loan = own.tires.includes(tires[0]) ? null : tires[0]
      data.projection = project(seat, active, rivals)
    }
  }
  return data
}
