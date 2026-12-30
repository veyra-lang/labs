// The way the rover drives, falls and gets up: the new simulation in the page.
// Called once, after the hooks in pack.mjs exist.
//
// pack.sim(binary, track, options) builds a race. It takes the new simulation
// (sim/rover.mjs and files/rover.wasm) and falls back to the one of the game
// when options.old is set or when the file did not arrive. Races on the server
// that runs today are built by the game itself and never come here.
import { rover } from './sim/rover.mjs'
import { chassis } from './kinds.mjs'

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
  if (car.off > 0.5 || car.stuck > 0.8) return press + ' to get back on the road'
  return ''
}

export function physics(host, pack) {
  let binary = null
  let loading = null
  const load = async () => {
    const answer = await fetch('pack/rover.wasm')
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
  pack.between = between
  pack.rescue = rescue
  pack.physics = {
    get ready() {
      return !!binary
    },
    load: ready,
  }
}
