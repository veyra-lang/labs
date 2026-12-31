// After the finish the race goes on: the rover drives by itself, and cameras beside the
// road show it like a replay. Behind the results runs the replay of the race, further
// than the race itself went: bots drive all rovers there.
const HZ = 120
const SCREENS = ['award', 'standings']
const LONG = 60 * HZ // after a look at the replay it starts again rather than reckon for long
const TAIL = 12 * HZ // an online race has no bots of its own here: its last seconds run again

export function encore(host) {
  return {
    /** Which camera shows the race: behind the line it is the television. */
    lens: race => (race.race.cars[race.me]?.finished && !race.watch ? 5 : race.cam),
    /** Every picture behind the results. `cut`: a new scene. */
    idle(race, dt, cut = false) {
      if (!race?.results || !SCREENS.includes(host.screen())) return
      const { replay, me } = race
      if (!replay?.seek) return
      const start = replay.shown ?? Math.max(0, replay.tick - TAIL)
      if (race.encore === undefined) {
        race.encore = start
        cut = true
      }
      race.encore += Math.min(0.1, dt) * HZ
      if (race.net && race.encore >= replay.tick) {
        race.encore = start
        cut = true
      }
      const { cars } = replay.seek(race.encore, !race.net)
      host.stage().frame(cars, me, 5, race.encore / HZ, dt, cut)
    },
    /** The first picture of the results, and of the way back from the replay. */
    still(race) {
      if (race.encore > race.replay?.tick + LONG) race.encore = undefined
      this.idle(race, 0, true)
    },
  }
}
