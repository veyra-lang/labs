// Reads the race for the music: how hot it is, who is near, whether the wheels touch the ground.
// Plain numbers in, plain words out, a few times a second. It never changes the race.
const FULL = 8.6 // metres a second that feel fast in a stock rover
const RIVAL = 1 // seconds to the next rover that make a fight

export function mood() {
  let heat = 0
  let since = 0
  let air = 0
  let bump = null
  let hurt = 0
  let before = 0
  return {
    /** The start of another race. */
    reset() {
      heat = since = air = hurt = before = 0
      bump = null
    },
    /** now: seconds, any clock that runs evenly. */
    read(race, now) {
      const dt = Math.min(0.5, Math.max(0, now - before))
      before = now
      const cars = race.race.cars
      const car = cars[race.me]
      const speed = Math.abs(car.speed) || 0
      const flying = car.wheels?.length
        ? car.wheels.every(w => !(w.load > 0.04))
        : car.grounded === 0
      air = flying && !car.tipped && speed > 2 ? air + dt : 0

      // A hard knock, a rover on its back or far beyond the edge: the band loses its place.
      const jolt = car.bump ?? 0
      if (bump !== null && jolt > bump + 0.42) hurt = 1.1
      bump = jolt
      const nodes = race.track.nodes
      const edge = nodes?.[Math.floor(car.s / race.track.step) % nodes.length]?.width ?? 99
      if (car.tipped || Math.abs(car.d) > edge + 0.25) hurt = Math.max(hurt, 0.7)
      hurt = Math.max(0, hurt - dt * (speed > FULL * 0.35 ? 1 : 0.25))

      const pace = speed / FULL
      let next = pace < 0.35 ? 0 : pace < 0.78 ? 1 : 2
      const near = cars.some(
        (c, i) =>
          i !== race.me &&
          !c.finished &&
          Math.abs(c.progress - car.progress) / Math.max(3, speed) < RIVAL,
      )
      if (near && pace > 0.45) next++
      if (car.boost > 0) next++
      next = Math.min(3, next)
      // Up at once, down only after a while: a bend is not the end of a fight.
      if (next >= heat) since = 0
      else since += dt
      if (next > heat || since > 2.6) {
        heat = next > heat ? next : heat - 1
        since = 0
      }

      const laps = race.laps || 1
      const length = race.track.length || 1
      const share = car.progress / length
      return {
        heat,
        near,
        air: air > 0.14,
        lost: hurt > 0,
        last: laps > 1 ? share >= laps - 1 : share >= 0.62,
        done: car.finished ? verdict(race, car) : null,
      }
    },
  }
}

/** 'win', 'podium' or 'lost', as the band will play it. */
export function verdict(race, car = race.race.cars[race.me]) {
  const field = race.players.length
  if (field === 1) {
    const goal = race.chase?.time ?? race.plan?.reference
    return goal && car.finished < goal ? 'win' : 'podium'
  }
  const place = race.results?.find(r => r.index === race.me)?.place ?? car.place
  if (place === 1) return 'win'
  return place <= 3 && place < field ? 'podium' : 'lost'
}
