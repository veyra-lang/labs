// The effects of the pack: coins, bells, horns, a switch, thunder. What they sound like
// is in sound/things.mjs, which event plays what in sound/cues.mjs. Songs are in music.mjs.
import { play, warm } from './sound/cues.mjs'

export function radio(context, destination, settings) {
  const out = context.createGain()
  out.gain.value = 0.48
  out.connect(destination)
  warm(context)
  return {
    /** Something happened. False when it makes no sound. */
    cue: (name, value) => context.state === 'running' && play(context, out, name, value),
    apply() {
      const s = settings()
      out.gain.setTargetAtTime(s.muted ? 0 : 0.62 * s.effects, context.currentTime, 0.02)
    },
    stop() {
      out.disconnect()
    },
  }
}
