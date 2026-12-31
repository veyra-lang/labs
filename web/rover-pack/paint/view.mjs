// The rover in the paint shop: turn it, come closer, and find the place under a finger.
import { picker } from './pick.mjs'

const RAD = Math.PI / 180
const FOV = 24
// The rover with its pennant in metres: what has to fit on the screen, and the middle of it.
const ROOM = { w: 1.06, h: 1.08, y: 0.45 }
// How far the rover is turned and from how high one looks, for each surface.
export const LOOKS = {
  back: [0, 14],
  left: [90, 12],
  right: [-90, 12],
  front: [180, 14],
  lid: [0, 72],
}
// The directions of u and v of every surface in the frame of the rover, and where it looks.
const AXES = {
  left: [
    [0, 0, 1],
    [0, 1, 0],
    [-1, 0, 0],
  ],
  right: [
    [0, 0, -1],
    [0, 1, 0],
    [1, 0, 0],
  ],
  lid: [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ],
  back: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  front: [
    [-1, 0, 0],
    [0, 1, 0],
    [0, 0, -1],
  ],
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

/** `free()` gives the part of the screen for the rover: { x, y, w, h }. */
export function view(host, stage, shell, free) {
  const V3 = host.T.V3
  const canvas = stage.renderer.domElement
  const now = { turn: 28, high: 20, zoom: 1, x: 0, y: 0 }
  const goal = { ...now }
  let speed = 0
  let applied = 0
  let pick = null
  let moved = true

  function place(cam, W, H) {
    const area = free()
    const scale = Math.min(area.w / ROOM.w, area.h / ROOM.h) * now.zoom
    const far = H / (2 * Math.tan((FOV * RAD) / 2) * scale)
    const high = now.high * RAD
    const y = ROOM.y + now.y
    cam.clearViewOffset()
    cam.fov = FOV
    cam.aspect = W / H
    cam.up.set(0, 1, 0)
    cam.position.set(now.x, y + Math.sin(high) * far, Math.cos(high) * far)
    cam.lookAt(now.x, y, 0)
    cam.setViewOffset(W, H, W / 2 - (area.x + area.w / 2), H / 2 - (area.y + area.h / 2), W, H)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    return true
  }
  const size = () => [Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)]

  const self = {
    now,
    goal,
    place,
    /** The rover was built anew. */
    fresh() {
      pick = null
      moved = true
    },
    get pick() {
      return (pick ??= picker(stage.model.root, shell()))
    },
    /** Moves on by `dt` seconds. True when the picture changes. */
    step(dt) {
      dt = clamp(dt, 0, 0.1) // a step back in time would throw the camera far away
      if (Math.abs(speed) > 0.5) {
        goal.turn += speed * dt
        speed *= Math.exp(-dt * 4.5)
      } else speed = 0
      const k = 1 - Math.exp(-dt * 14)
      let change = moved
      for (const key of Object.keys(now)) {
        const d = goal[key] - now[key]
        if (Math.abs(d) < (key === 'turn' || key === 'high' ? 0.02 : 0.0002)) {
          if (d) change = true
          now[key] = goal[key]
        } else {
          now[key] += d * k
          change = true
        }
      }
      moved = false
      if (change) {
        // The stage keeps its own angle, the other way round and in radians.
        const angle = -now.turn * RAD
        place(stage.camera, ...size())
        stage.changeYaw(angle - applied, 0)
        applied = angle
        stage.model.root.rotation.set(0, -angle, 0)
        stage.model.root.updateMatrixWorld(true)
      }
      return change
    },
    /** How far the stage says that the rover is turned: the garage may leave it at any angle. */
    turned(angle) {
      if (Math.abs(angle - applied) < 1e-6) return
      applied = angle
      moved = true
    },
    touch: () => (moved = true),
    orbit(dx, dy) {
      const k = 0.36 / Math.sqrt(now.zoom)
      goal.turn += dx * k
      goal.high = clamp(goal.high + dy * k, -8, 86)
      speed = 0
    },
    fling(v) {
      speed = clamp(v * 0.36, -420, 420)
    },
    zoom(k, x, y) {
      const before = goal.zoom
      goal.zoom = clamp(goal.zoom * k, 0.75, 5)
      if (x === undefined) return
      // The place under the pointer stays there.
      const area = free()
      const scale = Math.min(area.w / ROOM.w, area.h / ROOM.h)
      const move = 1 / (scale * before) - 1 / (scale * goal.zoom)
      self.pan((x - area.x - area.w / 2) * move, -(y - area.y - area.h / 2) * move)
      if (goal.zoom <= 1) goal.x = goal.y = 0
    },
    pan(x, y) {
      goal.x = clamp(goal.x + x, -0.42, 0.42)
      goal.y = clamp(goal.y + y, -0.32, 0.32)
    },
    /** Pixels a metre. */
    scale: () => 1 / self.perPixel(),
    perPixel() {
      const area = free()
      return 1 / (Math.min(area.w / ROOM.w, area.h / ROOM.h) * now.zoom)
    },
    /** Turns a surface to the viewer by the shorter way. */
    look(side) {
      const [turn, high] = LOOKS[side]
      speed = 0
      goal.turn += ((((turn - goal.turn + 180) % 360) + 360) % 360) - 180
      goal.high = high
      goal.x = goal.y = 0
      // Seen from above the rover is small: come closer.
      goal.zoom = side === 'lid' ? 1.3 : 1
    },
    /** The surface that faces the viewer most. */
    facing() {
      if (now.high > 50) return 'lid'
      const t = ((((now.turn + 45) % 360) + 360) % 360) / 90
      return ['back', 'left', 'front', 'right'][Math.floor(t)]
    },
    /** The place of the shell under a point of the screen, or null. */
    under(x, y) {
      const box = canvas.getBoundingClientRect()
      const cam = stage.camera
      const p = new V3(
        ((x - box.left) / box.width) * 2 - 1,
        1 - ((y - box.top) / box.height) * 2,
        0.5,
      ).unproject(cam)
      const o = cam.position
      const d = [p.x - o.x, p.y - o.y, p.z - o.z]
      const l = Math.hypot(...d)
      return self.pick.hit([o.x, o.y, o.z], [d[0] / l, d[1] / l, d[2] / l])
    },
    /** A place of the shell and an offset along it, as a point on the screen: { x, y, away }. */
    onScreen(side, u, v, du = 0, dv = 0) {
      const [u0, u1, v0, v1] = shell().face[side]
      let p = null
      for (let k = 0; k <= 1 && !p; k += 0.1)
        p = self.pick.where(side, u + ((u0 + u1) / 2 - u) * k, v + ((v0 + v1) / 2 - v) * k)
      if (!p) return null
      const e = stage.model.root.matrixWorld.elements
      const dir = ([x, y, z]) => [0, 1, 2].map(k => e[k] * x + e[k + 4] * y + e[k + 8] * z)
      const [a, b, n] = AXES[side].map(dir)
      const q = p.map((c, k) => c + a[k] * du + b[k] * dv)
      const cam = stage.camera
      const box = canvas.getBoundingClientRect()
      const s = new V3(...q).project(cam)
      const eye = [cam.position.x - p[0], cam.position.y - p[1], cam.position.z - p[2]]
      const dot = (eye[0] * n[0] + eye[1] * n[1] + eye[2] * n[2]) / Math.hypot(...eye)
      return {
        x: box.left + ((s.x + 1) / 2) * box.width,
        y: box.top + ((1 - s.y) / 2) * box.height,
        away: dot < 0.08,
      }
    },
  }
  return self
}
