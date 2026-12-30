// The authority steps at 60 Hz and usually sends the state of every third
// tick. Render poses live outside the VM. Never put a projected position into
// a hit test, message, score, replay or the next authoritative snapshot.
const rate = 0.06
const tau = Math.PI * 2
const cap = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const axes = ['x', 'y', 'z']
const facing = [...axes, 'yaw', 'pitch']
const columns = (data, keys) =>
  Object.fromEntries(keys.map(k => [k, new Float32Array(data[k].length)]))
function frame(vm) {
  return {
    tick: 0,
    player: columns(vm.a.player, [...facing, 'sport', 'alive']),
    fizz: columns(vm.a.fizz, [...axes, 'serial', 'age']),
  }
}
function copy(dest, src) {
  for (const name in dest) dest[name].set(src[name])
}
const blend = (from, to, t) => from + (to - from) * t
const turn = (from, to, t) => from + (((to - from + tau * 2.5) % tau) - Math.PI) * t

export function roomMotion(vm) {
  const { s, a, e } = vm
  const p = a.player,
    f = a.fizz
  const player = { ...p, ...columns(p, facing) }
  const fizz = { ...f, ...columns(f, axes) }
  const history = Array.from({ length: 5 }, () => frame(vm))
  let count = 0,
    last = -1,
    received = 0,
    timeline = 0,
    previousTime = -1,
    owner = -1,
    spawn = -1
  let vx = 0,
    vz = 0,
    x = 0,
    y = 0,
    z = 0,
    life = false
  const motion = { player, fizz, snapshot, sample, reset }
  function reset() {
    count = 0
    last = -1
    previousTime = -1
    owner = -1
    life = false
    spawn = -1
    vx = vz = 0
  }
  function snapshot(now) {
    const tick = s.clock
    if (!Number.isFinite(now)) return
    const before = history[last]
    if (before && tick < before.tick) return
    if (before && (tick - before.tick > 12 || now - received > 220)) reset()
    if (!count || history[last].tick !== tick) {
      last = (last + 1) % history.length
      count = Math.min(history.length, count + 1)
      if (count === 1) timeline = tick
      received = now
    }
    const current = history[last]
    current.tick = tick
    copy(current.player, p)
    copy(current.fizz, f)
  }
  function at(i) {
    return history[(last + history.length - i) % history.length]
  }
  // Follow the sender's clock between updates. A delayed or early packet
  // adjusts playback rate slightly instead of shifting the scene instantly.
  function sample(now, me, input) {
    if (!count) return null
    const latest = at(0)
    const elapsed = previousTime < 0 ? 0 : Math.max(0, now - previousTime)
    const stale = elapsed > 180 || now - received > 200
    previousTime = now
    const estimate = latest.tick + cap((now - received) * rate, 0, 4)
    if (!elapsed || stale) timeline = estimate
    else {
      const expected = timeline + elapsed * rate
      const correction = cap((estimate - expected) * 0.087, -elapsed * 0.004, elapsed * 0.004)
      timeline = cap(expected + correction, timeline, latest.tick + 4)
    }
    const remote = stale ? latest.tick : timeline - 3.3
    let l = latest,
      r = latest
    for (let i = 1; i < count && remote < l.tick; i++) {
      r = l
      l = at(i)
    }
    const t = l === r ? 1 : cap((remote - l.tick) / (r.tick - l.tick), 0, 1)
    for (let i = 0; i < s.population; i++) {
      // Never interpolate a new life from a corpse or across a teleport.
      if (
        i === me ||
        !p.alive[i] ||
        !l.player.alive[i] ||
        l.player.sport[i] !== p.sport[i] ||
        r.player.sport[i] !== p.sport[i] ||
        Math.abs(l.player.x[i] - r.player.x[i]) + Math.abs(l.player.z[i] - r.player.z[i]) > 3.1
      ) {
        for (const k of facing) player[k][i] = p[k][i]
      } else {
        for (const k of axes) player[k][i] = blend(l.player[k][i], r.player[k][i], t)
        player.yaw[i] = turn(l.player.yaw[i], r.player.yaw[i], t)
        player.pitch[i] = blend(l.player.pitch[i], r.player.pitch[i], t)
      }
    }
    for (let i = 0; i < f.age.length; i++) {
      if (f.age[i] <= 0) continue
      const same =
        l.fizz.serial[i] === f.serial[i] &&
        r.fizz.serial[i] === f.serial[i] &&
        l.fizz.age[i] > 0 &&
        r.fizz.age[i] > 0
      for (const k of axes) fizz[k][i] = same ? blend(l.fizz[k][i], r.fizz[k][i], t) : f[k][i]
    }
    if (!p.alive[me] || s.result !== -2) {
      life = false
      return motion
    }
    const dt = Math.min(0.07, elapsed * 0.001)
    const fresh =
      !life ||
      owner !== me ||
      spawn !== p.sport[me] ||
      stale ||
      Math.abs(p.x[me] - x) + Math.abs(p.y[me] - y) + Math.abs(p.z[me] - z) > 2.48
    if (fresh) {
      x = p.x[me]
      y = p.y[me]
      z = p.z[me]
      vx = p.vx[me]
      vz = p.vz[me]
      owner = me
      spawn = p.sport[me]
      life = true
    } else {
      // The local view has no packet of look-behind. Integrate the last
      // confirmed velocity and turn it with the current controls. Correction
      // is smoothed and restricted to a small, collision-free lead.
      const lead = cap((timeline - latest.tick) / 60, 0, 0.065)
      const active = now - received < 90
      let tx = p.vx[me],
        tz = p.vz[me]
      if (active && p.ground[me] && !p.dashTime[me] && !p.climbing[me] && input) {
        const len = Math.hypot(input.forward, input.side)
        const speed = Math.hypot(tx, tz)
        // Do not infer motion from pressing into a wall. Only redirect a
        // real velocity. A local stop can take effect before the next packet.
        if (len <= 0.01) tx = tz = 0
        else if (speed > 0.04) {
          const c = Math.cos(input.yaw),
            d = Math.sin(input.yaw)
          tx = ((input.forward * d + input.side * c) * speed) / len
          tz = ((input.side * d - input.forward * c) * speed) / len
        }
      }
      const steer = 1 - Math.exp(-dt * 29)
      vx = blend(vx, active ? tx : 0, steer)
      vz = blend(vz, active ? tz : 0, steer)
      const weight = 1 - Math.exp(-dt * (active ? 18 : 32))
      const targetX = p.x[me] + p.vx[me] * lead,
        targetZ = p.z[me] + p.vz[me] * lead
      const nextX = blend(x + dt * vx, targetX, weight),
        nextZ = blend(z + dt * vz, targetZ, weight)
      const deltaX = nextX - p.x[me],
        deltaZ = nextZ - p.z[me]
      const limit = Math.min(1, 0.72 / Math.max(0.0001, Math.hypot(deltaX, deltaZ)))
      const body = e.height(me)
      // Stay in a walkable opening. floorAt is a read-only Veyra query.
      // Test each axis separately so that sliding along a wall stays smooth.
      const px = p.x[me] + limit * deltaX,
        pz = p.z[me] + limit * deltaZ
      x = open(px, p.y[me], p.z[me], body) ? px : p.x[me]
      z = open(x, p.y[me], pz, body) ? pz : p.z[me]
      const lift = p.ground[me] ? 0 : cap(p.vy[me] * lead, -0.37, 0.37)
      y = blend(y + dt * p.vy[me], p.y[me] + lift, 1 - Math.exp(-dt * 31))
      y = cap(y, p.y[me] - 0.255, p.y[me] + 0.29)
      if (e.floorAt(x, y, z, body, 0) < 0) y = p.y[me]
    }
    player.x[me] = x
    player.y[me] = y
    player.z[me] = z
    return motion
  }
  function open(px, py, pz, height) {
    return (
      e.floorAt(px, py, pz, height, 0) >= 0 &&
      e.floorAt(px - 0.19, py, pz, height, 0) >= 0 &&
      e.floorAt(px + 0.19, py, pz, height, 0) >= 0 &&
      e.floorAt(px, py, pz - 0.19, height, 0) >= 0 &&
      e.floorAt(px, py, pz + 0.19, height, 0) >= 0
    )
  }
  return motion
}
