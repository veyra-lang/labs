// One hint, in the first races: how to start a slide. It stands on the screen before a
// bend that suits, twice in a race at most, until the player has held one slide. Then it
// never comes again.
import { braking } from './course/bends.mjs'

const BEFORE = 11 // metres before the bend
const ENOUGH = 4 // metres: this was a slide and not a slip
const TURN = 1.1 // radians
const FAST = 5.5 // m/s: a slide is no use in a slow bend
const TIMES = 2 // in one race

/** Bends that are worth a slide, in the order of the lap: { from, to, way }. */
export const suited = track =>
  braking(track)
    .filter(b => b.angle >= TURN && b.arrive >= FAST)
    .sort((a, b) => a.from - b.from)

/** The bend that comes now or in which the rover is, or null. `s` along the lap. */
export function coming(bends, s, length) {
  const at = d => ((d % length) + length) % length
  return bends.find(b => at(s - b.from + BEFORE) < at(b.to - b.from) * 0.6 + BEFORE) ?? null
}

/** Which bends of a race get the hint: each one once, `times` in all. */
export function chosen(bends, length, times = TIMES) {
  const had = new Set()
  let now = null
  return s => {
    const bend = s === null ? null : coming(bends, s, length)
    if (bend === now) return now
    now = bend && !had.has(bend) && had.size < times ? bend : null
    if (now) had.add(now)
    return now
  }
}

/** What to press. `way` is 1 for a bend to the right. */
export function words(by, way) {
  const right = way > 0
  if (by === 'stick') return `Turn <b>${right ? '→' : '←'}</b> and flick down to drift`
  if (by === 'touch') return `Slide: hold <b>${right ? '→' : '←'}</b>, tap the brake`
  if (by === 'pad') return 'Slide: steer, tap <kbd>LT</kbd>'
  const [steer, brake] = by === 'arrows' ? [right ? '→' : '←', '↓'] : [right ? 'D' : 'A', 'S']
  return `Slide: hold <kbd>${steer}</kbd>, tap <kbd>${brake}</kbd>`
}

export function teacher(host, pack) {
  let arrows = false
  addEventListener('keydown', e => {
    if (e.isTrusted && /^(Arrow|Key[WASD]$)/.test(e.code)) arrows = e.code[0] === 'A'
  })
  // A pause builds the display again; the race and its bends stay.
  const picks = new WeakMap()
  /** Called with every new race display. Returns what to do on each frame, or null. */
  return race => {
    if (pack.profile.slid || !race.plan || race.plan.rule === 'nobrake') return null
    const { ui } = host
    const actual = race.local.actual
    const root = ui.querySelector('.hud .pack-hud')
    if (!root || !actual.moves) return null
    if (!picks.has(race)) picks.set(race, chosen(suited(race.track), race.track.length))
    const pick = picks.get(race)
    const node = document.createElement('p')
    node.className = 'teach'
    node.hidden = true
    root.append(node)
    let shown = null
    return () => {
      if (!node.isConnected) return
      if (actual.moves.slid >= ENOUGH) {
        pack.profile.slid = true
        pack.save()
        return node.remove()
      }
      const car = race.race.cars[race.me]
      const now = pick(actual.tick && !car.finished && car.speed > 3 ? car.s : null)
      if (now === shown) return
      shown = now
      node.hidden = !now
      if (!now) return
      const by = host.settings().touch
        ? pack.profile.touch?.stick
          ? 'stick'
          : 'touch'
        : document.documentElement.classList.contains('pad')
          ? 'pad'
          : arrows
            ? 'arrows'
            : 'keys'
      node.innerHTML = words(by, now.way)
    }
  }
}
