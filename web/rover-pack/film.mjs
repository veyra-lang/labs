// The weather under every wheel of the new simulation (sim/rover.mjs).
//
// `underwheel(weather, race).lay(tick)` goes right before each step, like
// `underfoot` of forecast.mjs for the simulation of the game. There one place
// counts for the whole rover; here each wheel feels its own: two wheels in a
// pool pull the rover to that side. Everything follows from the clock and the
// place of the rover, so a race that goes back repeats itself.
import { feel } from './forecast.mjs'

const HZ = 120
const WIND = 0.034 // m/s² of push for each m/s of wind across the rover
const ROADS = 9
const FLOAT = 30 // (m/s)² at which a tire floats on the water as much as it ever does
const SOFT = [3, 4, 5, 6] // sand, mud, snow, ice: there water does something else
const over = v => v - Math.max(-4, Math.min(4, v)) // only what is more than a breeze

export function underwheel(weather, race) {
  const { body, wheel, hub, shape, route, rubber, film, mood, gust } = race.data
  const { per } = race
  const n = race.cars.length
  const rows = race.cars.map((_, i) => rubber.grip.subarray(i * ROADS, (i + 1) * ROADS))
  const { length, nodes } = weather.track
  // The kinds of road that the built-in driver may find ahead.
  const kinds = [...Array(ROADS).keys()].filter(k => race.data.kind.includes(k))
  const road = {}
  const felt = {}
  const air = [0, 0]
  let dryTick

  function clear() {
    film.hold.fill(1)
    film.wade.fill(1)
    film.more.fill(0)
    mood.grip.fill(1)
  }

  function wheels(i, t) {
    const x = body.qx[i]
    const y = body.qy[i]
    const z = body.qz[i]
    const w = body.qw[i]
    const at = Math.min(nodes.length - 1, Math.floor((body.s[i] / length) * nodes.length))
    // Right and back of the rover, measured along the road and across it.
    const { tx, tz } = route
    const right = (1 - 2 * (y * y + z * z)) * tx[at] + 2 * (x * z - y * w) * tz[at]
    const back = 2 * (x * z + y * w) * tx[at] + (1 - 2 * (x * x + y * y)) * tz[at]
    const rightOn = (1 - 2 * (y * y + z * z)) * tz[at] - 2 * (x * z - y * w) * tx[at]
    const backOn = 2 * (x * z + y * w) * tz[at] - (1 - 2 * (x * x + y * y)) * tx[at]
    // A slow tire pushes the water away and finds the road. Only a fast one floats.
    const rush = Math.min(1, (body.vx[i] * body.vx[i] + body.vz[i] * body.vz[i]) / FLOAT)
    for (let k = i * per; k < i * per + shape.wheels[i]; k++) {
      const s = body.s[i] + rightOn * hub.x[k] + backOn * hub.z[k]
      const d = body.d[i] + right * hub.x[k] + back * hub.z[k]
      const on = wheel.surface[k]
      weather.road(s, d, t, road)
      if (!SOFT.includes(on)) {
        road.wet *= 0.4 + 0.6 * rush
        road.pool *= 0.3 + 0.7 * rush
      }
      feel(on, rows[i], road, felt)
      film.hold[k] = felt.grip / rows[i][on]
      film.wade[k] = felt.drag
      film.more[k] = felt.more
    }
  }

  return {
    /** The grips without weather. Whoever changes a grip during a race writes here. */
    hold: rubber.grip,
    lay(tick) {
      const t = tick / HZ
      weather.wind(t, air)
      const now = weather.levels(t)
      const wet = now[0] || now[3] || now[4]
      // Loading a snapshot restores the grip the bots used, but the wheel
      // film is local. Reuse it only across consecutive dry ticks.
      if (!wet && dryTick !== tick - 1) clear()
      dryTick = wet ? undefined : tick
      for (let i = 0; i < n; i++) {
        const blows = tick > 0 && !body.finished[i]
        const push = blows ? WIND * weather.exposure(body.s[i], body.d[i]) : 0
        gust.x[i] = over(air[0]) * push
        gust.z[i] = over(air[1]) * push
        if (!wet) continue
        wheels(i, t)
        weather.road(body.s[i], body.d[i], t, road)
        for (const k of kinds)
          mood.grip[i * ROADS + k] = feel(k, rows[i], road, felt).grip / rows[i][k]
      }
    },
  }
}
