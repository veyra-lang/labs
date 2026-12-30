// A steady chase camera. The rover bounces on its springs; the view does not.
//
// The height of the camera has two parts. The first is the road, averaged over
// eight metres, so that a hill is followed at once and a bump is not seen.
// The second is the distance of the rover from that road, passed through a slow
// filter, so that a jump still lifts the view a little later.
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

export function ride() {
  let y = 0
  let rise = 0
  let dip = 0
  let rate = 0
  let roll = 0
  let last = 0
  // On a narrow screen the game turns the view to keep this body inside.
  const body = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }
  const out = { y: 0, grade: 0, ahead: 0, kick: 0, roll: 0, body }

  const level = (road, s, d) => {
    let sum = 0
    for (const p of POINTS) sum += p.weight * road.sample(s + p.along, d + p.side).y
    return sum / WHOLE
  }

  return function steady(reset, car, road, dt, view, settings) {
    const d = car.d || 0
    const base = level(road, car.s, d)
    const w = view === 1 ? ROOF : SLOW
    if (reset) {
      y = car.y - base
      rise = dip = rate = 0
      roll = car.roll || 0
      last = car.bump || 0
      body.pitch = car.pitch || 0
      out.grade = out.ahead = NaN
    }
    // Two equal low passes in a row, solved exactly for any frame time.
    const e = Math.exp(-w * dt)
    const x = car.y - base
    const gap = y - x
    const slope = (rise + w * gap) * dt
    y = x + (gap + slope) * e
    rise = (rise - w * slope) * e
    roll += ((car.roll || 0) - roll) * -Math.expm1(-dt * 5)
    // A hard hit makes one soft dip instead of a rattle.
    const bump = car.bump || 0
    if (settings.shake && !settings.reduced && bump > last + 0.25) rate -= 0.34 * Math.min(1, bump)
    last = bump
    for (let left = dt; left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120)
      rate += (-190 * dip - 17 * rate) * h
      dip += rate * h
    }
    out.y = base + y
    const soft = -Math.expm1(-dt * 5)
    const grade = (level(road, car.s + 2.5, d) - level(road, car.s - 2.5, d)) / 5
    const ahead = level(road, car.s + 3.4, d * 0.6) - base
    out.grade = Number.isNaN(out.grade) ? grade : out.grade + (grade - out.grade) * soft
    out.ahead = Number.isNaN(out.ahead) ? ahead : out.ahead + (ahead - out.ahead) * soft
    out.kick = dip
    out.roll = body.roll = roll
    body.x = car.x
    body.y = out.y
    body.z = car.z
    body.yaw = car.yaw
    body.pitch += ((car.pitch || 0) - body.pitch) * -Math.expm1(-dt * 4)
    return out
  }
}
