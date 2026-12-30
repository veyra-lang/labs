// Style scoring. Reads the live race and never changes it.
import { HZ } from './race.mjs'

const NEAR = 1 * HZ

export function flow(track, { me = 0, names = [] } = {}) {
  const self = {
    score: 0,
    pending: 0,
    moves: 0,
    timer: 0,
    best: 0,
    top: 0,
    pops: [],
    live: null,
    count: {
      drift: 0,
      air: 0,
      draft: 0,
      pass: 0,
      near: 0,
      cell: 0,
      nut: 0,
      launch: 0,
      clean: 0,
      crash: 0,
      flat: 0,
      jump: 0,
    },
  }
  let slide = 0
  let slideTime = 0
  let quiet = 0
  let fly = 0
  let draft = 0
  let draftGap = 0
  let flat = 0
  let bump = 0
  let lap = 0
  let hits = 0
  let last = 0
  const side = {}
  const cool = {}

  const times = () => Math.min(8, 1 + Math.floor(self.moves / 2))
  function add(name, points, { quietly = false } = {}) {
    self.pending += points
    self.moves++
    self.timer = 2.7
    if (!quietly) self.pops.push({ name, points: Math.round(points), at: last })
  }
  function bank() {
    if (!self.pending) return
    const total = Math.round(self.pending * times())
    self.score += total
    self.best = Math.max(self.best, total)
    self.top = Math.max(self.top, times())
    self.pops.push({ bank: true, points: total, times: times(), at: last })
    self.pending = self.moves = self.timer = 0
  }
  function drop() {
    self.count.crash++
    hits++
    if (self.pending > 60) self.pops.push({ lost: true, name: 'Chain lost', at: last })
    self.pending = self.moves = self.timer = 0
    slide = slideTime = fly = draft = 0
  }

  self.hear = event => {
    if (event.kind === 'pass') {
      self.count.pass++
      add(event.place === 1 ? 'Into the lead' : 'Overtake', event.place === 1 ? 250 : 150)
    } else if (event.kind === 'cell') {
      self.count.cell++
      add('Power cell', 15, { quietly: true })
    } else if (event.kind === 'nut') {
      self.count.nut++
      add('Golden nut', 400)
    } else if (event.kind === 'launch') {
      self.count.launch++
      add('Perfect start', 200)
    }
  }

  self.step = race => {
    const dt = 1 / HZ
    const car = race.cars[me]
    last = race.tick / HZ
    if (car.finished) {
      bank()
      return
    }
    const grip = car.wheels.reduce((n, w) => n + (w.load > 0.04), 0)
    const speed = car.speed

    if (car.bump > bump + 0.42 && race.tick > HZ) drop()
    bump = car.bump
    if (car.tipped) drop()

    const sliding = grip > 2 && speed > 3.4 && car.slip > 0.34 && Math.abs(car.yawRate) > 0.62
    if (sliding) {
      slide += speed * dt * 11
      slideTime += dt
      self.count.drift += speed * dt
      quiet = 0
      if (self.pending) self.timer = Math.max(self.timer, 1.5)
    } else if (slideTime) {
      quiet += dt
      if (quiet > 0.22) {
        if (slideTime > 0.35) add(slideTime > 1.2 ? 'Long drift' : 'Drift', slide)
        slide = slideTime = quiet = 0
      }
    }

    if (!grip && speed > 2) {
      fly += dt
      self.count.air += dt
    } else if (fly) {
      if (fly > 0.24 && !car.tipped) {
        self.count.jump++
        add(fly > 0.55 ? 'Big air' : 'Air', 60 + fly * 300)
      }
      fly = 0
    }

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
        add('Close call', 90)
      }
      side[j] = now
    })
    if (pulled) {
      draft += dt
      draftGap = 0
      self.count.draft += dt
      if (self.pending) self.timer = Math.max(self.timer, 1)
    } else if (draft) {
      draftGap += dt
      if (draftGap > 0.3) {
        if (draft > 0.7) add('Slipstream', draft * 70)
        draft = draftGap = 0
      }
    }

    if (speed > 9.4) {
      flat += dt
      self.count.flat += dt
      if (flat > 1) {
        add('Flat out', 60)
        flat = 0
      }
    } else flat = Math.max(0, flat - dt)

    if (car.lap !== lap) {
      if (car.lap > lap && lap >= 0 && !hits && race.tick > HZ * 5) {
        self.count.clean++
        add('Clean lap', 300)
      }
      lap = car.lap
      hits = 0
    }

    self.live =
      sliding && slideTime > 0.3
        ? 'Drift'
        : fly > 0.2
          ? 'Air'
          : pulled && draft > 0.5
            ? 'Slipstream'
            : null
    self.running = slide + (fly > 0.2 ? 60 + fly * 300 : 0) + (draft > 0.5 ? draft * 70 : 0)
    if (self.pending) {
      self.timer -= dt
      if (self.timer <= 0) bank()
    }
  }
  Object.defineProperty(self, 'times', { get: times })
  self.close = () => {
    if (slideTime > 0.35) add('Drift', slide, { quietly: true })
    bank()
    return self
  }
  /** A letter for the whole run, scaled by how long it took. */
  self.grade = seconds => grade(self.score, seconds)
  self.names = names
  self.track = track
  return self
}

export const GRADES = [
  ['S', 95],
  ['A', 62],
  ['B', 38],
  ['C', 18],
  ['D', 0],
]
export function grade(score, seconds) {
  const rate = score / Math.max(20, seconds || 0)
  return GRADES.find(g => rate >= g[1])[0]
}
