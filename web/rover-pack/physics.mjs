// The way the rover drives, falls and gets up: the new simulation in the page.
// Called once, after the hooks in pack.mjs exist.
//
// pack.sim(binary, track, options) builds a race. It takes the new simulation
// (sim/rover.mjs and files/rover.wasm) and falls back to the one of the game
// when options.old is set or when the file did not arrive. Races on the server
// that runs today are built by the game itself and never come here.
import { rover } from './sim/rover.mjs'
import { fieldReview } from './sim/review.mjs'
import { chassis } from './kinds.mjs'
import { VERSION } from './version.mjs'

const WHEEL =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3.4 10.5h17.2M12 13.5V21"/><circle cx="12" cy="12" r="1.6"/></svg>'
const turn = a => Math.atan2(Math.sin(a), Math.cos(a))

/** Between two ways to stand, along the shortest turn. Writes yaw, pitch, roll. */
export function between(to, a, b, k) {
  if (a.qw === undefined || b.qw === undefined) return
  const side = a.qx * b.qx + a.qy * b.qy + a.qz * b.qz + a.qw * b.qw < 0 ? -k : k
  let x = a.qx * (1 - k) + b.qx * side
  let y = a.qy * (1 - k) + b.qy * side
  let z = a.qz * (1 - k) + b.qz * side
  let w = a.qw * (1 - k) + b.qw * side
  const size = Math.sqrt(x * x + y * y + z * z + w * w) || 1
  x /= size
  y /= size
  z /= size
  w /= size
  // Right, up and back of the rover, as far as the angles need them.
  const bx = 2 * (x * z + y * w)
  const by = 2 * (y * z - x * w)
  const bz = 1 - 2 * (x * x + y * y)
  const ay = 2 * (x * y + z * w)
  const uy = 1 - 2 * (x * x + z * z)
  to.yaw = Math.atan2(-bx, bz)
  to.pitch = Math.atan2(-by, Math.sqrt(bx * bx + bz * bz))
  to.roll = Math.atan2(ay, uy)
  to.heading = a.heading + turn(b.heading - a.heading) * k
}

/** Does this rover need the button, and what does the screen say? */
export function rescue(car, touch = false) {
  // The simulation of the old server wants the button held for a while.
  if (car.hop === undefined) {
    if (!car.tipped && car.stuck < 1.6 && !car.recovery) return ''
    return touch ? 'Hold to recover' : 'Hold R to recover'
  }
  if (car.hop > 0 || car.finished || car.out) return ''
  const press = touch ? 'Tap' : 'Press R'
  if (car.tipped) return press + ' to flip back'
  if (car.off > 0.5 || car.stuck > 0.8)
    return touch ? 'Tap to recover' : 'Press R to get back on the road'
  return ''
}

export function physics(host, pack) {
  let binary = null
  let loading = null
  const load = async () => {
    // A returning player may still have the six-car binary in the HTTP cache.
    // Saving a copy also checks the exact bytes against the offline manifest.
    const integrity = typeof ROVER_WASM_INTEGRITY === 'string' ? ROVER_WASM_INTEGRITY : ''
    const answer = await fetch('pack/rover.wasm?v=' + VERSION, { integrity })
    if (!answer.ok) throw Error('rover.wasm: ' + answer.status)
    binary = await WebAssembly.compile(await answer.arrayBuffer())
  }
  /** The new simulation, ready to use. Never fails: without it the old one drives. */
  const ready = () =>
    (loading ??= load().catch(error => {
      loading = null
      console.warn('The new simulation did not load.', error)
    }))
  ready()

  pack.fuel = () => (binary ? null : ready())
  pack.sim = (wasm, track, options) => {
    if (!binary || options?.old) return host.sim(wasm, track, options)
    // A kind of rover is a chassis: see kinds.mjs.
    const players = options.players.map(p => ({ ...p, chassis: p?.chassis ?? chassis(p) }))
    return rover(binary, track, { ...options, players })
  }
  // The assist turns the wheel a little and lets go of the gas. A small wheel beside
  // the speed says so while it acts.
  let aided = -1
  pack.aid = (want, got) => {
    if (Math.abs(got.steer - want.steer) > 0.07 || want.throttle - got.throttle > 0.07)
      aided = performance.now()
    return got
  }
  const hud = pack.hud
  pack.hud = (race, base) => {
    const update = hud(race, base)
    const dial = host.ui.querySelector('.hud .dial > div')
    if (!dial || race.watch) return update
    const mark = document.createElement('i')
    mark.className = 'aid'
    mark.title = 'Assist'
    mark.innerHTML = WHEEL
    dial.append(mark)
    let on = false
    aided = -1
    return (...all) => {
      update(...all)
      const now = aided > 0 && performance.now() - aided < 350
      if (now !== on) mark.classList.toggle('on', (on = now))
    }
  }
  pack.between = between
  pack.rescue = rescue
  pack.physics = {
    fieldReview,
    get ready() {
      return !!binary
    },
    load: ready,
  }
}
