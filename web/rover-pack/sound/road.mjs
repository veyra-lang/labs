// One contact patch for each wheel. Mixed in proportion to the load on
// that wheel, so a rover can straddle deep mud and the dry timber bridge.
const clamp = n => Math.max(0, Math.min(1, n))
export const SURFACES = [
  'Asphalt',
  'Brick',
  'Timber',
  'Sand',
  'Mud',
  'Snow',
  'Ice',
  'Wet road',
  'Stone',
]

export function footprint() {
  return {
    pressure: new Float32Array(SURFACES.length),
    film: {},
    speed: 0,
    load: 0,
    slip: 0,
    brake: 0,
    wet: 0,
    mud: 0,
    grit: 0,
    snow: 0,
    ice: 0,
    wood: 0,
    brick: 0,
    stone: 0,
    tread: 0,
    wake: 0,
    previous: 0,
  }
}

export function contact(out, car, weather, t, tires, dt) {
  const row = out.pressure
  row.fill(0)
  let weight = 0,
    spin = 0,
    wet = 0,
    slip = 0,
    scrub = 0,
    powder = 0,
    mud = 0
  const speed = Math.abs(car.speed || 0)
  // Speed is signed in the simulation. Brake also engages reverse at rest.
  // Require a real pedal and forward travel; decelerating is not enough.
  const pedal =
    car.speed > 1.65 &&
    !(car.reverse > 0) &&
    car.grounded !== 0 &&
    car.grounded !== false &&
    !(car.upright < 0.55)
      ? clamp(((car.brake || 0) - 0.12) / 0.88)
      : 0
  const count = car.wheels?.length || 6
  for (let k = 0; k < 6; k++) {
    const w = car.wheels?.[k]
    const press = clamp(w?.load ?? (car.grounded === 0 ? 0 : 1))
    if (!press) continue
    const ground = w?.surface ?? car.surface ?? 0
    if (pedal && ground === 0 && k < count && w && !(w.omega < 0)) {
      // A loaded tire stores shear before its contact patch slips. Use
      // its own radius, so fitting tall tires doesn't imply locked wheels.
      const rim = Number.isFinite(w.omega) ? Math.abs(w.omega) * (w.radius || 0.105) : speed
      const lag = clamp((speed - rim) / (speed + 0.6))
      const shear = clamp(lag * 7.7 + Math.abs(w.slip ?? car.slip ?? 0) * 1.29 - 0.017)
      scrub += Math.min(1.6, w.load ?? 1) * Math.sqrt(shear)
    }
    row[ground] += press
    weight += press
    wet += clamp(w?.wet || 0) * press
    slip += clamp(Math.abs(w?.slip ?? car.slip ?? 0)) * press
    spin += Math.abs(w?.omega ?? speed / 0.105) * 0.105 * press
    powder += clamp(w?.snow || 0) * press
    mud += clamp(w?.mud || 0) * press
  }
  const scale = 1 / Math.max(weight, 0.01)
  const film =
    weather && Number.isFinite(car.s) ? weather.road(car.s, car.d ?? 0, t, out.film) : null
  out.speed = Math.min(29, 0.67 * speed + 0.33 * spin * scale)
  out.load = Math.sqrt(weight / 6)
  out.slip = clamp(slip * scale + Math.abs(speed - spin * scale) * 0.09)
  const water = clamp(
    Math.max(wet * scale, film?.wet ?? 0, (film?.pool ?? 0) * 0.85, row[7] * scale),
  )
  out.wet = water
  out.wake = Math.max(out.wake * Math.exp(-dt * 6), clamp((water - out.previous) * 1.8))
  out.previous = water
  out.snow = clamp(row[5] * scale + powder * scale * 0.41 + (film?.snow ?? 0))
  out.mud = clamp(row[4] * scale + mud * scale * 0.36 + row[3] * scale * water * 0.34)
  out.grit = clamp((row[3] * scale + (film?.sand ?? 0)) * (1 - 0.63 * water))
  out.ice = row[6] * scale
  out.wood = row[2] * scale
  out.brick = row[1] * scale
  out.stone = row[8] * scale
  const dry = clamp(1 - 7 * water - 5 * (out.snow + out.mud + out.grit))
  out.brake = pedal * clamp((speed - 1.65) / 2.45) * clamp(scrub / count) * dry
  out.tread = tires === 3 ? 1 : tires === 2 ? 0.65 : tires === 1 ? 0.31 : 0.08
  return out
}

export const edgeSound = surface =>
  surface === 5
    ? 'powder'
    : surface === 4
      ? 'squelch'
      : surface === 7
        ? 'spray'
        : [3, 8].includes(surface)
          ? 'pebble'
          : null

/** One entry sound per rover, even if all six wheels cross together. */
export function edge(p) {
  if (p.load < 0.14 || p.speed < 1.4) return null
  if (p.mud > 0.48) return 'squelch'
  if (p.snow > 0.44) return 'powder'
  if (p.wet > 0.54) return 'spray'
  if (p.stone + p.grit > 0.53) return 'pebble'
  return null
}
