// A steady chase camera. The rover bounces on its springs, slides and hits walls;
// the view does not. Everything the camera looks at goes through a filter here:
// place, direction, height, speed and turning.
//
// The height has two parts. The first is the road, averaged over eight metres, so
// that a hill is followed at once and a bump is not seen. The second is the distance
// of the rover from that road, passed through a slow filter, so that a jump still
// lifts the view a little later.
//
// The place follows with the speed of the rover, so at a steady speed the camera is
// not late. A blow changes that speed in one moment: the camera then runs on a little
// and comes back, never farther than LOOSE.
const REACH = 4
const STEP = 0.8
// Three rows of points side by side, so that a rut or a curb is averaged as well.
// Each row starts a third of a step later: together they also see short ripples.
const ROWS = [-0.7, 0, 0.7]
const POINTS = ROWS.flatMap((side, row) =>
  Array.from({ length: (2 * REACH) / STEP + 1 }, (_, k) => {
    const along = k * STEP - REACH + ((row - 1) * STEP) / 3
    return { side, along, weight: 0.5 + 0.5 * Math.cos((Math.PI * along) / (REACH + STEP)) }
  }),
)
const WHOLE = POINTS.reduce((sum, p) => sum + p.weight, 0)
// Radians per second. The roof camera sits close to the lidar and must stay near it.
const SLOW = 5.2
const ROOF = 16
const LAND = 11
const TICK = 1 / 120
const FOLLOW = 9 // how hard the place is held, 1/s
const SENSE = 10 // how fast a new speed of the rover is believed, 1/s
const LOOSE = 0.7 // metres that a blow may move the rover out of its place in the picture
const SPIN = 3.4 // the fastest turn of the view, rad/s
const SWING = 15 // how fast that turn may begin or end, rad/s2

const wrap = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2))
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
/** Two equal low passes in a row, solved exactly for any frame time. */
function calm(state, to, w, dt) {
  const e = Math.exp(-w * dt)
  const gap = state.v - to
  const slope = (state.rate + w * gap) * dt
  state.v = to + (gap + slope) * e
  state.rate = (state.rate - w * slope) * e
  return state.v
}
const still = v => ({ v, rate: 0 })

/** raised() -> how much higher the body of the rover stands than that of a new one. */
export function ride(raised = () => 0) {
  let high = still(0)
  let roll = still(0)
  let pitch = still(0)
  let speed = still(0)
  let turn = still(0)
  let grade = still(0)
  let ahead = still(0)
  let up = 0
  let land = still(0)
  let pace = still(0)
  let mile = 0
  let lift = still(0)
  let pushX = still(0)
  let pushZ = still(0)
  let place = null
  let mark = 0
  // The place: where it is, how fast it moves, and the speed of the rover, smoothed.
  const at = { x: 0, z: 0, vx: 0, vz: 0, sx: 0, sz: 0 }
  const was = { x: 0, z: 0 }
  let yaw = 0
  let spin = 0
  let nose = 0
  // On a narrow screen the game turns the view to keep this body inside.
  const body = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }
  const out = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    speed: 0,
    turn: 0,
    grade: 0,
    ahead: 0,
    kick: 0,
    roll: 0,
    body,
    floor,
    keep,
  }

  const level = (road, s, d) => {
    let sum = 0
    for (const p of POINTS) sum += p.weight * road.sample(s + p.along, d + p.side).y
    return sum / WHOLE
  }
  /** Keep a height above the ground behind the rover without a jerk. */
  function floor(ground, want, dt) {
    const need = Math.max(0, ground - want)
    // The deeper it would sink, the faster it rises.
    const w = need > lift.v ? 8 + 30 * Math.min(1, Math.max(0, need - lift.v - 0.1) * 3) : 4
    return want + calm(lift, need, w, dt)
  }

  /**
   * Keep the camera between the walls. The nearest place of the road is followed from
   * frame to frame: looked for anew it jumps in a tight bend, and the camera with it.
   * What the walls push is filtered, so a rover against a wall does not throw the view.
   */
  function keep(p, road, s, margin, dt) {
    let k = place === null ? s : place + (s - mark)
    mark = s
    let node
    for (let i = 0; i < 5; i++) {
      node = road.sample(k)
      const dx = p.x - node.x
      const dz = p.z - node.z
      const side = dx * Math.cos(node.yaw) + dz * Math.sin(node.yaw)
      const along = dx * Math.sin(node.yaw) - dz * Math.cos(node.yaw)
      const step = along / Math.max(0.55, 1 - side * (node.curve || 0))
      k = clamp(k + clamp(step, -0.8, 0.8), s - 5.3, s + 5.3)
      if (Math.abs(step) < 0.002) break
    }
    place = k
    node = road.sample(k)
    const [cos, sin] = [Math.cos(node.yaw), Math.sin(node.yaw)]
    const side = (p.x - node.x) * cos + (p.z - node.z) * sin
    const soft = 0.26
    const over = Math.abs(side) - (node.width - margin - soft)
    const back = over > 0 ? Math.sign(side) * ((soft * over) / (soft + over) - over) : 0
    p.x += calm(pushX, back * cos, 8, dt)
    p.z += calm(pushZ, back * sin, 8, dt)
    return road.sample(k, side + back)
  }

  /** Turn towards an angle: quick, but it begins and ends softly. */
  function swing(to, h) {
    const gap = wrap(to - yaw)
    const size = Math.abs(gap)
    // Never faster than it can stop again.
    const most = Math.min(SPIN, 7.5 * size, Math.sqrt(1.3 * SWING * size))
    const want = Math.sign(gap) * most
    spin += clamp((want - spin) * 14 * h, -SWING * h, SWING * h)
    yaw += spin * h
  }
  function chase(x, z, vx, vz, h) {
    const quick = -Math.expm1(-SENSE * h)
    at.sx += (vx - at.sx) * quick
    at.sz += (vz - at.sz) * quick
    at.vx += (FOLLOW * FOLLOW * (x - at.x) + 2 * FOLLOW * (at.sx - at.vx)) * h
    at.vz += (FOLLOW * FOLLOW * (z - at.z) + 2 * FOLLOW * (at.sz - at.vz)) * h
    at.x += at.vx * h
    at.z += at.vz * h
  }

  return function steady(reset, car, road, dt, view, settings) {
    // Rejoin on the new road without sweeping through intervening scenery.
    reset ||= !!car.netReset
    const d = car.d || 0
    // The road is filtered once more, for edges and holes. The filter is late by 2 / LAND
    // seconds, so it looks as far ahead as the rover goes in that time.
    const gone = reset ? 0 : car.s - mile
    if (dt > 0 && Math.abs(gone) < 3) calm(pace, gone / dt, 5, dt)
    mile = car.s
    const lead = reset ? 0 : clamp((pace.v * 2) / LAND, -2.4, 2.4)
    const under = level(road, car.s + lead, d)
    if (reset) land = still(under)
    const base = calm(land, under, LAND, dt)
    const hill = (level(road, car.s + 2.5, d) - level(road, car.s - 2.5, d)) / 5
    const next = level(road, car.s + 3.4, d * 0.6) - level(road, car.s, d)
    const way = road.sample(car.s).yaw
    const head = car.heading ?? car.yaw ?? 0
    const to = head + wrap(way - head) * (car.tipped ? 0.92 : 0.15)
    const fast = Math.abs(car.speed || 0)
    if (reset) {
      high = still(car.y - base)
      roll = still(car.roll || 0)
      pitch = still(car.pitch || 0)
      speed = still(fast)
      turn = still(Math.abs(car.yawRate || 0))
      grade = still(hill)
      ahead = still(next)
      lift = still(0)
      pushX = still(0)
      pushZ = still(0)
      place = null
      up = raised()
      pace = still(0)
      yaw = to
      spin = 0
      nose = car.yaw || 0
      at.x = was.x = car.x
      at.z = was.z = car.z
      at.vx = at.sx = car.vx || 0
      at.vz = at.sz = car.vz || 0
    }
    // In steps as long as those of the simulation, whatever the screen does.
    const steps = Math.max(1, Math.round(dt / TICK))
    const h = dt / steps
    if (dt > 0 && !reset) {
      const vx = (car.x - was.x) / dt
      const vz = (car.z - was.z) / dt
      for (let k = 1; k <= steps; k++) {
        swing(to, h)
        chase(was.x + vx * h * (k - 1), was.z + vz * h * (k - 1), vx, vz, h)
      }
      nose += wrap((car.yaw || 0) - nose) * -Math.expm1(-dt * 6)
    }
    was.x = car.x
    was.z = car.z
    const [ox, oz] = [at.x - car.x, at.z - car.z]
    const far = Math.sqrt(ox * ox + oz * oz)
    const held = far > 1e-4 ? (LOOSE * Math.tanh(far / LOOSE)) / far : 1
    out.x = car.x + ox * held
    out.z = car.z + oz * held
    out.yaw = yaw
    up += (raised() - up) * -Math.expm1(-dt * 5)
    out.y =
      base + calm(high, car.y - base, view === 1 ? ROOF : SLOW, dt) + (view === 1 ? 0 : up * 0.7)
    out.speed = calm(speed, fast, 5, dt)
    out.turn = calm(turn, Math.abs(car.yawRate || 0), 7, dt)
    out.grade = calm(grade, hill, 8, dt)
    out.ahead = calm(ahead, next, 8, dt)
    out.roll = body.roll = calm(roll, car.roll || 0, 7, dt)
    body.pitch = calm(pitch, car.pitch || 0, 6, dt)
    body.x = out.x
    body.y = out.y
    body.z = out.z
    body.yaw = nose
    return out
  }
}
