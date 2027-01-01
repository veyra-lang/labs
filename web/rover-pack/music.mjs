// The music that follows the race. The songs are notes (music/songs), their sounds are computed
// (music/studio.mjs), and the band (music/live.mjs) turns the race into music on the beat.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { regionOf } from './course/catalog.mjs'
import { live } from './music/live.mjs'
import { mood } from './music/mood.mjs'
import { SONGS, songOf } from './music/songs/index.mjs'
import { workshop } from './music/workshop.mjs'

const EVERY = 45 // milliseconds between two looks at the race
const STAY = 1.4 // seconds that another island must stay chosen before the menu changes its song

/** A phone, or a computer with few cores. */
const small = () =>
  !!globalThis.matchMedia?.('(pointer: coarse)').matches ||
  (globalThis.navigator?.hardwareConcurrency ?? 8) <= 4

export function music(host, pack) {
  let stage = null
  let timer = 0
  let frame = { race: null, at: 0 }
  let region = null // the island whose song plays
  let chosen = null // the circuit that the menu showed last
  let since = 0
  let seen = null
  const feel = mood()
  const studio = workshop(SONGS)
  const seconds = () => performance.now() / 1000
  const volume = () =>
    host.settings().muted ? 0 : Math.max(0, Math.min(1, pack.profile.music ?? 0.5))

  /** The island of the race, or the last one until somebody chooses another in the menu. */
  function island(race, now) {
    const track = host.profile().track ?? 0
    if (race?.track) {
      region = race.track.region ?? 0
      chosen = track
    } else if (region === null) {
      region = regionOf(track)
      chosen = track
    } else if (track === chosen) since = now
    else if (now - since > STAY) {
      region = regionOf(track)
      chosen = track
    }
    return region === 6 ? 4 : region === 7 ? 2 : region
  }
  /** What the band has to know now. */
  function state() {
    const now = seconds()
    const race = host.race()
    const screen = host.screen()
    const song = songOf(island(race, now))
    if (!volume() || document.hidden) return { song, scene: 'off' }
    const base = { song, scene: 'menu', countdown: 0 }
    if (screen === 'loading') return { ...base, scene: 'wait' }
    if (!race || race.watch || screen === 'award' || screen === 'standings') return base
    if (screen === 'pause' || screen === 'settings') return { ...base, scene: 'pause' }
    if (screen !== 'race') return base
    if (seen !== race) {
      seen = race
      feel.reset()
    }
    const s = race.race?.cars?.[race.me] ? feel.read(race, now) : {}
    // The countdown stands still between two frames, the sound does not.
    const countdown = race.countdown - (frame.race === race ? Math.min(0.1, now - frame.at) : 0)
    return { ...base, ...s, scene: 'race', running: race.race?.tick > 0, countdown }
  }
  function look() {
    if (!stage) return
    stage.volume(volume())
    stage.tick(state(), seconds())
  }

  // The browser is silent until the first touch. The quiet song is ready by then.
  const early = setInterval(() => {
    if (!globalThis.document?.getElementById('progress')?.hidden || !volume()) return
    clearInterval(early)
    studio.prepare(songOf(island(host.race(), seconds())))
  }, 700)
  early.unref?.()

  pack.music = {
    /** The game made or resumed its audio context. */
    wake(context) {
      if (stage?.context === context) return
      stage?.stop()
      clearInterval(early)
      stage = Object.assign(
        live(context, pack.sound?.master?.(context) ?? context.destination, studio.load, small()),
        { context },
      )
      clearInterval(timer)
      timer = setInterval(look, EVERY)
    },
    /** Make room for something that must be heard. depth 0..1 is what is left of the music. */
    duck: (depth = 0.45, length = 0.4) => stage?.duck(depth, length),
    get now() {
      return stage?.act ?? null
    },
  }
  // Called after every frame of a race: the countdown is fresh now.
  pack.mood = race => {
    frame = { race, at: seconds() }
  }
  const horn = pack.horn
  pack.horn = (...all) => {
    pack.music.duck(0.4, 0.45)
    return horn?.(...all)
  }
  const option = pack.option
  pack.option = (input, key) => {
    const done = option(input, key)
    if (key === 'pack-music') look()
    return done
  }
}
