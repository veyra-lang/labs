// The pennant on its thin mast. It has weight, so it stays behind when the
// rover turns, starts, brakes or hits a bump, swings past and settles.
//
// The top of the mast is a mass on a spring that lives in the world, not in the
// rover: it feels only how its resting place moves. Between two pictures the
// swing is solved exactly, so 30, 60 and 144 pictures a second look the same
// and nothing can blow up. This is only a picture. The race does not know it.
const G = 9.81
export const LENGTH = 0.62 // the mast in the numbers of the simulation
// Where the mast stands on the rover, and how tall it is drawn (metres).
const BASE = { x: -0.25, y: 0.51, z: -0.076 }
const TALL = 0.531

const SWING = { pull: 10.4, damp: 0.13 } // 1.7 times a second, still after three seconds
const BEND = { pull: 34, damp: 0.12 } // the middle of the mast trembles faster
const TWIST = { pull: 11.5, damp: 0.17 } // the flag turns on the mast
const WIND = 0.034 // how hard the air pushes at speed
const MOST = 0.3 // the mast never bends further than this
const TURN = 0.85
const JUMP = 1.4 // metres in one picture: the rover was put somewhere else

/** One swinging number, moved on by dt under a steady push. Exact at any dt. */
export function swing(at, speed, push, { pull, damp }, dt) {
  const rest = push / (pull * pull)
  const slow = pull * damp
  const w = pull * Math.sqrt(1 - damp * damp)
  const a = at - rest
  const b = (speed + slow * a) / w
  const e = Math.exp(-slow * dt)
  const c = Math.cos(w * dt)
  const s = Math.sin(w * dt)
  const x = e * (a * c + b * s)
  return [rest + x, e * ((b * w - slow * a) * c - (a * w + slow * b) * s)]
}

// A soft end: small swings stay as they are, large ones never pass the limit.
const soft = (v, most) => {
  const k = v / most
  return v / Math.sqrt(1 + k * k)
}
/** Keep the energy of a swing below that of a swing as wide as `most`. */
const hold = (at, speed, most, pull) => {
  const wild = Math.hypot(at[0], at[1], speed[0] / pull, speed[1] / pull) / most
  if (wild > 1) for (const list of [at, speed]) for (let k = 0; k < 2; k++) list[k] /= wild
}
// How the mast bends from its foot (0) to the top (1).
const LEAN = [0, 0.0859, 0.3125, 0.6328, 1]
const BOW = [0, 0.55, 1, 0.75, 0]

/** The pennant of one rover. `step` returns true while it moves. */
export function whip() {
  const at = [0, 0]
  const speed = [0, 0]
  const bow = [0, 0]
  const bowSpeed = [0, 0]
  let twist = 0
  let twistSpeed = 0
  let last = null
  const out = Array.from({ length: 5 }, () => ({ x: 0, y: 0, z: 0 }))

  const self = {
    mast: out,
    twist: 0,
    /** car: x, y, z, yaw, pitch, roll. dt in seconds. cut: a new scene. */
    step(car, dt, cut = false) {
      const yaw = car.yaw || 0
      const pitch = car.pitch || 0
      const roll = car.roll || 0
      const cy = Math.cos(yaw)
      const sy = Math.sin(yaw)
      const cp = Math.cos(pitch)
      const sp = Math.sin(pitch)
      const cr = Math.cos(roll)
      const sr = Math.sin(roll)
      // The rover's own axes in the world, as the game turns its model.
      const right = [cy * cr - sy * sp * sr, cp * sr, sy * cr + cy * sp * sr]
      const up = [-cy * sr - sy * sp * cr, cp * cr, -sy * sr + cy * sp * cr]
      const back = [-sy * cp, -sp, cy * cp]
      const top = BASE.y + TALL
      const px = (car.x || 0) + right[0] * BASE.x + up[0] * top + back[0] * BASE.z
      const py = (car.y || 0) + right[1] * BASE.x + up[1] * top + back[1] * BASE.z
      const pz = (car.z || 0) + right[2] * BASE.x + up[2] * top + back[2] * BASE.z

      if (
        !last ||
        cut ||
        dt < 0 ||
        dt > 0.3 ||
        Math.hypot(px - last.x, py - last.y, pz - last.z) > JUMP
      ) {
        // Somewhere else, or a long wait: go on from here without a jerk.
        last = { x: px, y: py, z: pz, yaw, vx: 0, vz: 0, vyaw: 0, fresh: true }
        if (cut) speed[0] = speed[1] = bowSpeed[0] = bowSpeed[1] = twistSpeed = 0
      } else if (dt > 0) {
        const vx = (px - last.x) / dt
        const vz = (pz - last.z) / dt
        const turned = Math.atan2(Math.sin(yaw - last.yaw), Math.cos(yaw - last.yaw))
        const vyaw = turned / dt
        // The foot changed its speed; the top did not notice yet.
        const kx = last.fresh ? 0 : last.vx - vx
        const kz = last.fresh ? 0 : last.vz - vz
        const kt = last.fresh ? 0 : last.vyaw - vyaw
        // Gravity pulls a leaning mast over, the wind pushes it back.
        const v = Math.hypot(vx, vz)
        const pushX = G * up[0] - WIND * v * vx
        const pushZ = G * up[2] - WIND * v * vz
        ;[at[0], speed[0]] = swing(at[0], speed[0] + kx, pushX, SWING, dt)
        ;[at[1], speed[1]] = swing(at[1], speed[1] + kz, pushZ, SWING, dt)
        ;[bow[0], bowSpeed[0]] = swing(bow[0], bowSpeed[0] + kx * 0.7, 0, BEND, dt)
        ;[bow[1], bowSpeed[1]] = swing(bow[1], bowSpeed[1] + kz * 0.7, 0, BEND, dt)
        ;[twist, twistSpeed] = swing(twist, twistSpeed + kt, 0, TWIST, dt)
        // Nothing keeps more swing than the mast can show, so it always calms down soon.
        hold(at, speed, MOST * 1.3, SWING.pull)
        hold(bow, bowSpeed, 0.08, BEND.pull)
        const wild = Math.hypot(twist, twistSpeed / TWIST.pull) / (TURN * 1.3)
        if (wild > 1) ((twist /= wild), (twistSpeed /= wild))
        last = { x: px, y: py, z: pz, yaw, vx, vz, vyaw, fresh: false }
      }

      // Into the frame of the rover, and into joints of equal length.
      const long = Math.hypot(at[0], at[1])
      const k = long > 1e-9 ? soft(long, MOST) / long : 1
      const lx = (at[0] * right[0] + at[1] * right[2]) * k
      const lz = (at[0] * back[0] + at[1] * back[2]) * k
      const bx = soft(bow[0] * right[0] + bow[1] * right[2], 0.05)
      const bz = soft(bow[0] * back[0] + bow[1] * back[2], 0.05)
      const part = LENGTH / 4
      let y = 0
      for (let j = 1; j < 5; j++) {
        const x = lx * LEAN[j] + bx * BOW[j]
        const z = lz * LEAN[j] + bz * BOW[j]
        const dx = x - out[j - 1].x
        const dz = z - out[j - 1].z
        y += Math.sqrt(Math.max(part * part * 0.2, part * part - dx * dx - dz * dz))
        out[j].x = x
        out[j].y = y
        out[j].z = z
      }
      self.twist = soft(twist, TURN)
      const calm =
        Math.abs(at[0]) + Math.abs(at[1]) + Math.abs(bow[0]) + Math.abs(bow[1]) < 0.0012 &&
        Math.hypot(...speed, ...bowSpeed) < 0.012 &&
        Math.abs(twist) < 0.003 &&
        Math.abs(twistSpeed) < 0.03
      return !calm
    },
    /** Write the swing onto what the game draws. */
    wear(car) {
      if (!Array.isArray(car.mast)) car.mast = Array.from({ length: 5 }, () => ({}))
      for (let j = 0; j < 5; j++) Object.assign(car.mast[j], out[j])
      car.mastTwist = self.twist
      // The camera, the glow on the road and the sound read the top of the mast.
      const own = Object.getOwnPropertyDescriptor(car, 'mastX')
      if (!own || own.writable) {
        car.mastX = out[4].x
        car.mastZ = out[4].z
      }
    },
  }
  return self
}

/** The pennants of all rovers in a race. */
export function pennants() {
  let list = []
  return (cars, dt, cut = false, active = null) => {
    if (list.length !== cars.length) list = new Array(cars.length)
    const update = i => {
      const mast = (list[i] ??= whip())
      mast.step(cars[i], dt, cut)
      mast.wear(cars[i])
    }
    if (active) for (const i of active) update(i)
    else for (let i = 0; i < cars.length; i++) update(i)
  }
}
