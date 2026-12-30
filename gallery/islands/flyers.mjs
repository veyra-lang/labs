// Flyers of different skill for the Falling isles. Tests use them to set the
// medals and to check that a newcomer clears the first sky.
export const flyers = {
  // think: ticks between two decisions. aim: how far the heading is off.
  // eye: error when judging a glide. nerve: seconds kept in hand for the ship.
  // greed: seeds taken past the quota. rest: wind that is enough to leave ground.
  // pause: seconds to look around after each seed. plan: pull of seeds that lie
  // close together.
  newcomer: {
    think: 66,
    aim: 0.3,
    eye: 0.42,
    nerve: 34,
    greed: 0,
    slip: 0.12,
    rest: 0.4,
    pause: 1.9,
    plan: 0,
  },
  regular: {
    think: 30,
    aim: 0.13,
    eye: 0.18,
    nerve: 24,
    greed: 3,
    slip: 0.03,
    rest: 0.65,
    pause: 0.7,
    plan: 0.5,
  },
  skilled: {
    think: 20,
    aim: 0.03,
    eye: 0.04,
    nerve: 18,
    greed: 12,
    slip: 0,
    rest: 0.55,
    pause: 0.05,
    plan: 0.3,
  },
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))

export function flySkies(
  vm,
  skill,
  { seed = 1, until = () => false, stop = 120 * 60 * 40, debug } = {},
) {
  const { e, a, get } = vm
  let r = seed >>> 0 || 1,
    ticks = 0,
    goal = null,
    off = 0,
    judge = 1,
    asleep = 0,
    jump = false,
    stuck = 0,
    climbing = -1,
    banned = -1,
    bannedTill = 0,
    around = 0,
    got = 0,
    dazed = 0,
    way = 0,
    lastX = 0,
    lastZ = 0,
    held = 0
  const random = () => {
    r ^= r << 13
    r ^= r >>> 17
    r ^= r << 5
    return (r >>> 0) / 4294967296
  }
  const top = (x, z) => e.Land_top(clamp(Math.floor(x), 0, 159), clamp(Math.floor(z), 0, 159))
  const flat = (x, z) => Math.hypot(x - get('px'), z - get('pz'))
  const under = () => {
    const p = a.piece[Math.floor(get('px')) + 160 * Math.floor(get('pz'))]
    return p ? Math.floor((p - 1) / 12) : -1
  }
  const holds = (k, secs) =>
    k < 0 || (a['isle.fate'][k] < 3 && (a['isle.at'][k] - get('skyTick')) / 120 + 6 > secs)
  function choose() {
    const px = get('px'),
      py = get('py'),
      pz = get('pz')
    const dockFar = flat(get('dockX'), get('dockZ')) / 8 + 5
    const left = e.skyLeft() / 120
    const open = get('dockOpen')
    const enough = get('gathered') >= get('quota') + skill.greed
    if (open && (enough || left < dockFar + skill.nerve))
      return { x: get('dockX'), y: 35, z: get('dockZ'), dock: true }
    let best = null,
      cost = 1e9
    for (let i = 0; i < get('gems'); i++) {
      if (!a['gem.here'][i]) continue
      const x = a['gem.x'][i],
        y = a['gem.y'][i],
        z = a['gem.z'][i],
        k = a['gem.isle'][i]
      const d = Math.hypot(x - px, z - pz)
      const secs =
        d / 9 +
        Math.max(0, y - py) * 0.25 +
        (k < 0 ? 2 : 0) +
        (!get('onGround') && d > get('wind') * full() ? 6 : 0)
      if (!holds(k, secs + 1.5)) continue
      // A good route goes where more seeds lie close together.
      let near = 0
      for (let j = 0; skill.plan && j < get('gems'); j++)
        if (j !== i && a['gem.here'][j] && Math.hypot(a['gem.x'][j] - x, a['gem.z'][j] - z) < 15)
          near++
      const worth =
        secs - near * skill.plan - (a['gem.kind'][i] === 1 ? 1.5 : 0) + (goal?.gem === i ? -3 : 0)
      if (worth < cost) {
        cost = worth
        best = { x, y: y - 1, z, gem: i, air: k < 0 }
      }
    }
    if (best) return best
    return { x: get('dockX'), y: 35, z: get('dockZ'), dock: true }
  }
  // How far a full sail carries, as this flyer believes.
  const full = () => (1 / 0.17) * 9.2 * (1 + 0.4 * a.outfit[0]) * judge
  // The column of wind that leaves the shortest way to a place.
  function lift(x, z, far, less = 1e9) {
    let best = -1,
      cost = 1e9
    for (let i = 0; i < get('vents'); i++) {
      if (i === banned && ticks < bannedTill) continue
      const vx = a['vent.x'][i],
        vz = a['vent.z'][i],
        d = flat(vx, vz),
        left = Math.hypot(x - vx, z - vz)
      if (d > far || left > less) continue
      // The foot of a column stands on ground, so come in above it.
      const bare = top(vx, vz) < 0,
        mine = i === under()
      if (!bare && !mine && d > 3 && a['vent.y'][i] + 3 > get('py') + 1.6 - d * 0.16) continue
      const length = d * 0.7 + left
      if (length < cost) {
        cost = length
        best = i
      }
    }
    return best
  }
  function steer(x, z, speed = 1) {
    const dx = x - get('px'),
      dz = z - get('pz'),
      d = Math.hypot(dx, dz) || 1
    e.yaw.value = Math.atan2(dx, -dz) + (d > 4 ? off : 0)
    return speed
  }
  while (get('skyPhase') !== 2 && ticks < stop && !until()) {
    if (get('skyPhase') === 1) {
      e.takeOutfit(Math.floor(random() * 3))
      goal = null
      climbing = -1
      continue
    }
    if (!goal || ticks % skill.think === 0) {
      goal = choose()
      off = (random() + random() - 1) * skill.aim * 2
      judge = 1 + (random() + random() - 1) * skill.eye * 2
      if (random() < skill.slip) asleep = 40
      const moved = Math.hypot(get('px') - lastX, get('pz') - lastZ)
      stuck = moved < skill.think * 0.018 ? stuck + 1 : 0
      lastX = get('px')
      lastZ = get('pz')
    }
    let { x, y, z } = goal
    const py = get('py'),
      ground = !!get('onGround'),
      same = ground && under() >= 0 && under() === goalIsle(goal)
    // A place beyond one full sail needs a column of wind on the way.
    let via = -1
    const range = get('wind') * full()
    if (!same && flat(x, z) > (ground ? full() * 0.9 : range)) {
      via = lift(x, z, ground ? full() * 0.85 : range * 0.85, flat(x, z) - 9)
      // Nothing leads on from here. Any column in range is better than none.
      if (via < 0 && !ground && climbing < 0) climbing = lift(x, z, range * 0.8)
      if (via >= 0) {
        x = a['vent.x'][via]
        y = a['vent.y'][via] + 6
        z = a['vent.z'][via]
      }
    }
    // Blocks of height that one block of glide costs.
    const sink = 0.14,
      d = flat(x, z)
    const enough = py - y > d * sink * judge + 1.5 && range > d - 3
    let forward = 1,
      strafe = 0
    jump = false
    if (climbing >= 0) {
      const vx = a['vent.x'][climbing],
        vz = a['vent.z'][climbing],
        far = flat(vx, vz),
        high = py > a['vent.top'][climbing] - 3
      const clear = py > y + d * sink + 5 && get('wind') > 0.95
      const lost = !ground && far > 4 && range < far && top(get('px'), get('pz')) >= 0
      if (clear || high || lost || far > 45 || (via === climbing && far < 3)) {
        if (far < 4) {
          banned = climbing
          bannedTill = ticks + 420
        }
        climbing = -1
      } else {
        forward = steer(vx, vz, far < 1.2 ? 0.12 : far < 4 && !ground ? 0.5 : 1)
        jump = far < 2.7 || !ground || (stuck > 0 && held % 50 < 24)
      }
    }
    if (climbing < 0) {
      forward = steer(x, z)
      if (ground) {
        if (!same && !enough) {
          // The column of this island is the safe way up.
          const i = under() >= 0 ? under() : lift(x, z, 26)
          if (i >= 0) climbing = i
          // Without a column near, wait for a full sail.
          else if (get('wind') < skill.rest + 0.17 && d > 8) forward = 0
        }
        // Leap at an edge, or over a step that stopped the walk.
        const ax = get('px') + Math.sin(get('yaw')) * 1.3,
          az = get('pz') - Math.cos(get('yaw')) * 1.3
        const edge = top(ax, az) < py - 3
        jump = edge ? held % 40 > 4 : stuck > 0 && held % 50 < 24
      } else {
        // Hold the sail until the place below is reached, then let go.
        const over = d < 1.6 && via < 0
        const dive = py - y > d * 0.9 + 3 && (goal.air || top(get('px'), get('pz')) >= 0)
        jump = !(over || (dive && d < 14 * judge))
        if (over) forward = clamp(d / 1.6, 0, 1) * 0.6
        const floor = top(get('px'), get('pz'))
        const elsewhere = under() !== goalIsle(goal)
        // Rest on the ground below before the next crossing.
        if (elsewhere && get('wind') < skill.rest && d > 8 && floor >= 0 && py - floor < 16) {
          jump = false
          forward = 0
        } else if (via >= 0 && d < 3) climbing = via
        else if (!enough && d > 5) {
          const home = under() >= 0 && under() === goalIsle(goal)
          const own = under()
          const i = home
            ? -1
            : own >= 0 && own !== banned
              ? own
              : lift(x, z, Math.min(40, range * 0.8))
          if (i >= 0 && py < a['vent.top'][i] - 8) climbing = i
          // Nothing helps from here. Land, rest and start again.
          else if (floor >= 0 && py > floor) {
            jump = false
            if (!home) forward = 0.1
          }
        }
      }
    }
    // A wall that will not let go: walk around it for a moment.
    if (stuck > 3 && ticks > around) {
      around = ticks + 90
      way = random() * 6.28
      stuck = 0
    }
    if (ticks < around) {
      e.yaw.value = way
      forward = 1
      jump = jump && held % 50 < 24
    }
    if (got !== get('gathered')) {
      got = get('gathered')
      dazed = skill.pause * 120 * (0.6 + 0.8 * random())
    }
    if (dazed > 0) {
      dazed--
      forward = 0
      jump = !ground && top(get('px'), get('pz')) < 0
    }
    if (asleep > 0) {
      asleep--
      jump = false
    }
    held++
    // The rules read a fresh press, so a held key is let go now and then.
    if (get('onGround') && jump && held % 26 === 0) jump = false
    e.skyStep(strafe, forward, jump ? 1 : 0, 0)
    debug?.(goal, climbing, stuck, jump)
    ticks++
  }
  function goalIsle(g) {
    return g.dock ? 1 : g.air ? -2 : a['gem.isle'][g.gem]
  }
  return {
    cleared: get('skyNo') - (get('skyPhase') === 1 ? 0 : 1),
    points: get('points'),
    seeds: get('gatheredAll'),
    combo: get('comboBest'),
    ticks,
    by: get('endedBy'),
  }
}
