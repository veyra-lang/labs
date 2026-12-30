// The ship and the gates, heard. It follows the state after each frame.
import { tones } from '../gallery/tones.mjs'

export function cockpit() {
  const air = tones.bed('air', { type: 'bandpass', hz: 500, q: 0.6, rate: 0.8 }),
    core = tones.bed('core', { wave: 'sawtooth', pitch: 52, type: 'lowpass', hz: 220, q: 0.8 })
  let gate = 0,
    clock = 0,
    burning = false,
    outcome = 0
  return {
    quiet() {
      air.set(0)
      core.set(0)
    },
    frame(s) {
      const pace = s.speed / 200
      air.set(0.02 + 0.055 * pace + 0.05 * s.boost, 380 + 900 * pace + 900 * s.boost)
      core.set(0.03 + 0.03 * s.boost, 150 + 240 * pace + 420 * s.boost)
      const burn = s.boost > 0.2
      if (burn && !burning)
        tones.noise({ dur: 0.7, gain: 0.16, from: 400, to: 3200, q: 0.7, wet: 0.3 })
      burning = burn
      // A rewind or a new course moves back. Only a gate just passed makes a sound.
      if (s.gate === gate + 1 && s.clock > clock) {
        if (s.lastEvent > 0) {
          tones.chain(Math.min(14, s.chain), { root: 60 })
          if (s.lastEvent === 2)
            tones.note(2093, { type: 'triangle', dur: 0.5, gain: 0.05, after: 0.06, wet: 0.9 })
          tones.noise({ dur: 0.24, gain: 0.09, from: 900, to: 4200, q: 1.2 })
        } else {
          tones.play('thud')
          tones.note(150, { type: 'sawtooth', dur: 0.34, gain: 0.12, to: 55 })
        }
      }
      if (s.outcome && !outcome) tones.play(s.outcome > 0 ? 'win' : 'lose')
      gate = s.gate
      clock = s.clock
      outcome = s.outcome
    },
  }
}
