// The turbine and what else the race rules need from the simulation of a race.
// `gate(race, jets)` answers the same questions for both simulations: the one of
// the game (six rows of wheels a rover, only a yaw) and the new one, sim/rover.mjs
// (eight rows, a real way to stand). No browser code, and only + and * on numbers
// of the race, so that every engine finds the same bits.

// The push of the new simulation goes to the body, not to the wheels: m/s² at
// rest, the speed where it ends, how much harder it hits in the first moment, and
// how many ticks that takes to fade. The garage may give a rover its own jet.
export const JET = { thrust: 6.5, peak: 14, kick: 1.4, fade: 36 }
// The roads are too short for a full push at any speed. From 11 to 14 m/s every jet
// eases down to `push`; a big one still kicks harder and ends later, at its own peak.
const FAST = { from: 11, over: 3, push: 3 }

export function gate(race, jets) {
  const { body, wheel } = race.data
  const solid = !!body.qw
  const per = race.per ?? 6
  const own = race.cars.map((_, i) => {
    const { thrust = JET.thrust, peak = JET.peak } = jets?.[i] ?? JET
    return { ...JET, thrust, peak }
  })
  /** How much harder it hits after `lit` ticks: the first moment kicks. */
  const hit = (i, lit) => 1 + own[i].kick * Math.max(0, 1 - (lit - 1) / own[i].fade)
  return {
    /** True for the new simulation. */
    solid,
    hit,
    /** How many wheels touch the ground. */
    touching(i) {
      let n = 0
      for (let w = 0; w < per; w++) if (wheel.load[i * per + w] > 0.04) n++
      return n
    },
    /** Which way it looks, on the ground. */
    ahead(i) {
      if (!solid) return [Math.sin(body.yaw[i]), -Math.cos(body.yaw[i])]
      const x = body.qx[i]
      const y = body.qy[i]
      return [-2 * (x * body.qz[i] + y * body.qw[i]), 2 * (x * x + y * y) - 1]
    },
    /**
     * A slide: from the tap that starts it until the driver lets it go, on every
     * ground, and 12 to 50 degrees without a tap. Not a rover that spins.
     */
    sliding(i) {
      if (!solid) return body.slip[i] > 0.34 && Math.abs(body.yawRate[i]) > 0.62
      const angle = Math.abs(body.angle[i])
      return angle < 0.87 && (angle > 0.21 || body.drift[i] !== 0)
    },
    /** The turbine burns for `lit` ticks now; 0 = it is off. */
    blow(i, lit) {
      const jet = own[i]
      const fast = Math.max(0, Math.min(1, (body.speed[i] - FAST.from) / FAST.over))
      const push = jet.thrust - Math.max(0, jet.thrust - FAST.push) * fast
      body.thrust[i] = lit ? push * hit(i, lit) : 0
      body.thrustTop[i] = jet.peak
    },
  }
}
