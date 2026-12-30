// Counts what a player does in a race: drifts, jumps, overtakes, crashes.
// Reads the live race and never changes it.
import { HZ } from './race.mjs'

const NEAR = 1 * HZ

export function moves(me = 0) {
  const self = {
    live: null, // the move that fills the turbo tank right now
    count: {
      drift: 0,
      air: 0,
      draft: 0,
      pass: 0,
      near: 0,
      cell: 0,
      nut: 0,
      launch: 0,
      crash: 0,
    },
  }
  let slide = 0
  let fly = 0
  let draft = 0
  let bump = 0
  let tipped = false
  const side = {}
  const cool = {}

  self.hear = event => {
    if (['pass', 'cell', 'nut', 'launch'].includes(event.kind)) self.count[event.kind]++
  }

  self.step = race => {
    const dt = 1 / HZ
    const car = race.cars[me]
    self.live = null
    if (car.finished) return
    const grip = car.wheels.reduce((n, w) => n + (w.load > 0.04), 0)
    const speed = car.speed

    // A hard hit or a fall on the side is a crash. Lying there is not another one.
    if ((car.bump > bump + 0.42 && race.tick > HZ) || (car.tipped && !tipped)) {
      self.count.crash++
      slide = fly = draft = 0
    }
    bump = car.bump
    tipped = !!car.tipped

    const sliding = grip > 2 && speed > 3.4 && car.slip > 0.34 && Math.abs(car.yawRate) > 0.62
    slide = sliding ? slide + dt : 0
    if (sliding) self.count.drift += speed * dt

    fly = !grip && speed > 2 ? fly + dt : 0
    if (fly) self.count.air += dt

    let pulled = false
    const fx = Math.sin(car.yaw)
    const fz = -Math.cos(car.yaw)
    race.cars.forEach((other, j) => {
      if (j === me || speed < 3) return
      const dx = other.x - car.x
      const dz = other.z - car.z
      const ahead = dx * fx + dz * fz
      const across = Math.abs(-dx * fz + dz * fx)
      if (speed > 4 && ahead > 0.9 && ahead < 5.6 && across < 0.62 && other.speed > 3) pulled = true
      const now = ahead > 0
      if (
        side[j] !== undefined &&
        side[j] !== now &&
        across < 1.05 &&
        across > 0.4 &&
        Math.abs(ahead) < 1 &&
        Math.abs(speed - other.speed) > 1.1 &&
        race.tick - (cool[j] ?? -1e9) > NEAR
      ) {
        cool[j] = race.tick
        self.count.near++
      }
      side[j] = now
    })
    draft = pulled ? draft + dt : 0
    if (pulled) self.count.draft += dt

    self.live = slide > 0.2 ? 'Drift' : fly > 0.15 ? 'Air' : draft > 0.3 ? 'Slipstream' : null
  }
  return self
}
