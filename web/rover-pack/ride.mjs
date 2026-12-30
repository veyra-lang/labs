// A steady chase camera. The rover bounces on its springs; the view does not.
//
// The height of the camera has two parts. The first is the road, averaged over
// a few metres, so that a slope is followed at once and a bump is not seen.
// The second is the distance of the rover from that road, passed through a slow
// filter, so that a jump still lifts the view a little later.
const REACH = 2.5
const STEP = 0.25
// Smooth weights: points that enter or leave the average do not move it.
const WEIGHTS = Array.from(
  { length: (2 * REACH) / STEP + 1 },
  (_, k) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (k + 1)) / ((2 * REACH) / STEP + 2)),
)
const WHOLE = WEIGHTS.reduce((a, b) => a + b)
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
  const out = { y: 0, grade: 0, ahead: 0, kick: 0, roll: 0 }

  const level = (road, s, d) => {
    let sum = 0
    WEIGHTS.forEach((w, k) => (sum += w * road.sample(s - REACH + k * STEP, d).y))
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
    out.grade = (level(road, car.s + 1, d) - level(road, car.s - 1, d)) / 2
    out.ahead = level(road, car.s + 3.4, d * 0.6) - base
    out.kick = dip
    out.roll = roll
    return out
  }
}
