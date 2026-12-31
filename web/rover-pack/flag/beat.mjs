// How the lamp in a pennant beats. A pure function of the clock of the race, so a
// pause holds it, and a replay and a photo show what was there.
//
// A lamp of this kind is quick but not sudden: it rises, holds with a little life in
// it, and glows on for a moment after the current is gone. Once a second is slow
// enough for everybody, and who asked for calm pictures gets a steady light.
export const BEAT = 1 // half a second on, half a second off
const HALF = BEAT / 2
const RISE = 0.11
const LEFT = 0.035 // what is still there before the next beat
const BREATH = 2.6

const smooth = t => t * t * (3 - 2 * t)
const mod = (a, n) => ((a % n) + n) % n
/** After the current is gone: most of it goes at once, a rest stays warm for longer. */
const fade = t => 0.8 * Math.exp(-t / 0.075) + 0.2 * Math.exp(-t / 0.28)

const MODES = {
  blink(t) {
    const u = mod(t, BEAT)
    if (u < RISE) return LEFT + (1 - LEFT) * smooth(u / RISE)
    if (u < HALF) return 1 - 0.05 * Math.sin(((u - RISE) / (HALF - RISE)) * Math.PI * 4) ** 2
    return Math.max(LEFT, fade(u - HALF))
  },
  pulse: t => 0.08 + 0.92 * (0.5 - 0.5 * Math.cos((mod(t, BREATH) / BREATH) * 2 * Math.PI)) ** 1.4,
  steady: () => 0.94,
  rainbow: () => 0.94,
  off: () => 0,
}
/** The light of a lamp, 0 to 1. */
export const light = (mode, t, calm = false) =>
  mode === 'off' ? 0 : calm ? 0.85 : (MODES[mode] ?? MODES.blink)(t)

/** Every rover has its own beat, so a grid never flashes as one. */
export const phase = i => mod(i * 0.381966, 1) * BEAT

/** The clock of a race: runs on from the lights at the start into the race. */
export const clockOf = (time, countdown) => (time > 0 ? time : -Math.max(0, countdown || 0))
