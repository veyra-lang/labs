// The music that follows the race.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { jukebox } from './music/jukebox.mjs'

const near = 4 // metres between two rovers that fight for a place

export function music(host, pack) {
  let box = null
  const settings = () => ({ muted: host.settings().muted, music: pack.profile.music })
  pack.music = {
    /** The game made or resumed its audio context. */
    wake(context) {
      if (box?.context === context) return
      box?.stop()
      box = Object.assign(jukebox(context, context.destination, settings), { context })
      box.apply()
    },
  }
  pack.mood = race => {
    if (!box) return
    const region = race?.track.region ?? 0
    if (!race || race.results) return box.mood(0, region)
    const car = race.race.cars[race.me]
    if (!car || race.countdown > 0.2) return box.mood(1, region)
    const a = race.local?.actual
    const last = race.laps > 1 && car.lap >= race.laps - 1
    const close =
      race.players.length > 1 &&
      race.race.cars.some((c, i) => i !== race.me && Math.abs(c.progress - car.progress) < near)
    box.mood(
      last || a?.burning?.(race.me) || a?.style?.times > 3 ? 3 : close || car.speed > 7.5 ? 2 : 1,
      region,
    )
  }
  const option = pack.option
  pack.option = (input, key) => {
    const done = option(input, key)
    if (key === 'pack-music') box?.apply()
    return done
  }
}
