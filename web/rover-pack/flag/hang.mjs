// The pennants on the masts: meshes, light and wind. The game asks for one when it
// builds a rover (places/flag.mjs) and tells it where the top of the mast is.
//
// Meshes are shared by all rovers with the same shape. What differs between rovers
// stands in four numbers of the material and in two small ones of the glow.
import { STANDARD, colours, full } from '../flag.mjs'
import { clockOf, light, phase } from './beat.mjs'
import { HALO_F, HALO_V } from './shade.mjs'
import { shape } from './shapes.mjs'

const HANG = 0.56 // the flag points to the side and a little back, so one sees it from everywhere
const FAR = 20 // metres: from here on a flag is a few pixels
const GONE = 70 // and from here on nobody sees a glow around it
const TAU = Math.PI * 2
// Bodies stand on the mast and look ahead. Sheets hang: how much they give way to the wind.
const STAND = { ball: 1, duck: 1 }
const CLOTH = { square: 1, swallow: 1, streamer: 1, checks: 1, kite: 0.55 }

/** The colour of the rainbow at a place, as the shader makes it. */
export function rainbow(h, out) {
  for (let k = 0; k < 3; k++) {
    const x = h + (k ? (k === 1 ? 0.6667 : 0.3333) : 0)
    const c = Math.max(0, Math.min(1, Math.abs((x - Math.floor(x)) * 6 - 3) - 1))
    out[k] = c * c * (3 - 2 * c) + 0.012
  }
  return out
}

/** The wind on a flag at this speed: { lean, bend, high }. Written into `out`. */
export function wind(speed, cloth, calm, out) {
  const v = Math.abs(speed) || 0
  const k = (v * v) / (v * v + 30)
  out.lean = k * (0.12 + 0.3 * cloth)
  out.bend = 0.25 + 1.5 * k
  out.high = calm ? 0.02 : 0.05 + 0.075 * k
  return out
}

export function flags(host, pack) {
  const { T } = host
  const meshes = new Map()
  /** The geometry of a shape. It stays: another rover may wear it, now or in the next race. */
  function geometry(id, detail) {
    const key = id + detail
    if (meshes.has(key)) return meshes.get(key)
    const s = shape(id, detail)
    const g = new T.Geometry()
    for (const [name, size] of [
      ['position', 3],
      ['normal', 3],
      ['color', 3],
      ['finish', 4],
      ['uv', 2],
    ])
      g.setAttribute(name, new T.Attribute(s[name], size))
    g.setIndex(new T.Attribute(s.index, 1))
    g.computeBoundingSphere()
    // The wind carries it to all sides.
    g.boundingSphere.radius += Math.max(0.05, s.box[1] * 0.6)
    g.userData.flag = s.box
    g.dispose = () => {}
    meshes.set(key, g)
    return g
  }

  // One small square for the glow of every rover.
  let square = null
  let glowing = null
  function halo() {
    if (!square) {
      square = new T.Plane(1, 1)
      square.dispose = () => {}
      square.computeBoundingSphere()
      square.boundingSphere.radius = 0.7
    }
    const material = new T.Shader({
      vertexShader: HALO_V,
      fragmentShader: HALO_F,
      uniforms: {
        colour: { value: new T.V4() },
        box: { value: new T.V4() },
        turn: { value: new T.V2(1, 0) },
        wide: { value: 0 },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      blending: 1,
      fog: false,
    })
    const mesh = new T.Mesh(square, material)
    mesh.name = 'Glow around the pennant'
    mesh.renderOrder = 4
    return mesh
  }

  // ---- the clock ----
  let clock = 0
  let field = [] // the rovers of the race, in their order
  let racing = false
  let dark = 0.3
  let haze = 0
  const calm = () => !!host.settings().reduced
  /** A kind with four wheels hands over a view of its car. */
  function indexOf(car) {
    const i = field.indexOf(car)
    return i < 0 ? field.indexOf(Object.getPrototypeOf(car)) : i
  }
  const torn = car => !!pack.torn?.(car) || !!pack.torn?.(Object.getPrototypeOf(car))
  const air = {}
  const ray = [0, 0, 0]
  const hue = () => (calm() ? 0.1 : (clock * 0.3) % 1)

  const look = () => ({
    flagInk: { value: new T.V4(1, 0, 0, 0) },
    flagGlow: { value: new T.V4(1, 0.05, 0, 0) },
    flagWind: { value: new T.V4(0, 0, 0, 0) },
    flagLamp: { value: new T.V4(0, 1, 0, 0) },
  })
  const tint = new T.Color()
  const paint = (to, hex, gain = 1) => {
    tint.set(hex)
    to.x = tint.r * gain
    to.y = tint.g * gain
    to.z = tint.b * gain
  }

  /**
   * Hang a pennant on a mast. mast: the mesh of the mast, its foot is its place on the
   * rover. detail: 0 for the others, more for your own rover and the garage.
   */
  function hang(root, mast, detail, material, loadout) {
    const fine = detail ? 2 : 1
    const own = (material.userData.flag ??= look())
    const head = new T.Mesh(geometry('leaf', fine), material)
    head.name = 'Retroreflective beacon'
    head.castShadow = true
    head.rotation.order = 'YXZ'
    const glow = loadout?.ghost ? null : halo()
    if (glow) head.add(glow)
    let now = STANDARD
    let cloth = 0
    let stands = false
    let near = fine
    const self = {
      head,
      get choice() {
        return now
      },
      /** Another pennant: from the shop, or only to look at it. */
      wear(raw, skin = loadout?.skin ?? 0) {
        now = full(raw)
        const c = colours(raw, skin)
        paint(own.flagInk.value, c.ink)
        own.flagInk.value.w = now.beat === 'rainbow' ? 1 : 0
        paint(own.flagGlow.value, c.glow)
        cloth = CLOTH[now.shape] ?? 0
        stands = !!STAND[now.shape]
        near = fine
        head.geometry = geometry(now.shape, fine)
        const [from, to, low, high] = head.geometry.userData.flag
        if (!glow) return
        const u = glow.material.uniforms
        u.box.value.set((from + to) / 2, (to - from) / 2, (high - low) / 2, 0.2)
        u.wide.value = (low + high) / 2
      },
      /** Once a picture, when the mast has its place. */
      pose(car) {
        const i = racing ? indexOf(car) : 0
        const lost = racing && torn(car)
        const on = lost ? 0 : light(now.beat, clock + phase(Math.max(0, i)), calm())
        wind(lost ? 0 : car.speed, cloth, calm() || lost, air)
        const swept = stands ? 0 : HANG + air.lean
        head.rotateY(swept - (car.mastTwist || 0))
        const [from, to, low, high] = head.geometry.userData.flag
        // Where the waves are follows from the clock and the way, so a replay shows the same.
        const way = clock * 4.6 + (car.progress || 0) * 2.1 + i * 1.7
        own.flagWind.value.set(air.bend, air.high, way % TAU, hue())
        own.flagGlow.value.w = on
        // The lamp for the lid: in the frame of the rover, a little out from the mast.
        const out = (from + to) * 0.5
        const lamp = own.flagLamp.value
        lamp.set(
          mast.position.x + head.position.x - Math.cos(swept) * out,
          mast.position.y + head.position.y + (low + high) / 2,
          mast.position.z + head.position.z + Math.sin(swept) * out,
          on * (0.12 + 0.88 * dark),
        )
        let away = 0
        if (racing) {
          const at = head.matrixWorld.elements
          const eye = host.stage()?.camera?.position
          if (eye) away = Math.hypot(at[12] - eye.x, at[13] - eye.y, at[14] - eye.z)
          const next = away > FAR ? 0 : fine
          if (next !== near) head.geometry = geometry(now.shape, (near = next))
        }
        if (!glow) return
        const strong = on * (0.16 + 0.5 * dark + 0.45 * haze) * Math.max(0, 1 - away / GONE)
        glow.visible = strong > 0.006
        if (!glow.visible) return
        const u = glow.material.uniforms
        const c = u.colour.value
        if (now.beat === 'rainbow') {
          rainbow(0.2 - hue(), ray)
          c.set(ray[0], ray[1], ray[2], strong)
        } else {
          const g = own.flagGlow.value
          c.set(g.x, g.y, g.z, strong)
        }
        // Mist carries the light further.
        u.box.value.w = 0.19 + 0.16 * haze
        const bent = stands ? 0 : air.bend * (cloth || 0.2) * to * 0.4
        u.turn.value.set(Math.cos(bent), Math.sin(bent))
      },
      dispose() {
        glow?.material.dispose()
      },
    }
    self.wear(loadout?.flag, loadout?.skin)
    root.userData.flag = self
    return self
  }

  // ---- the light on the road ----
  const order = []
  const gaps = []
  /** Lamps for the shader of the road: the nearest ones when there are more rovers than places. */
  function road(stage, cars, only) {
    const at = stage.roadUniforms.beacons.value
    const ink = stage.roadUniforms.beaconInk?.value
    if (!ink) return false
    const eye = host.stage()?.camera?.position
    const many = cars.length > at.length && eye
    order.length = cars.length
    for (let i = 0; i < cars.length; i++) {
      order[i] = i
      if (many) gaps[i] = Math.hypot(cars[i].x - eye.x, cars[i].z - eye.z)
    }
    if (many) order.sort((a, b) => gaps[a] - gaps[b])
    const players = host.race()?.players
    for (let k = 0; k < at.length; k++) {
      const i = order[k]
      const car = cars[i]
      if (!car || (only >= 0 && only !== i)) {
        at[k].w = 0
        continue
      }
      const wears = players?.[i]?.loadout
      const now = worn(wears)
      const on = torn(car) ? 0 : light(now.beat, clock + phase(i), calm())
      // From the frame of the rover into the world, as the game turns its model.
      const foot = pack.types.foot(i)
      const top = car.mast?.[4]
      const a = foot[0] + (car.mastX || 0) * 0.8564516
      const c = foot[2] + (car.mastZ || 0) * 0.8564516
      const l = foot[1] + (top?.y ?? 0.62) * 0.8564516
      const [cy, sy] = [Math.cos(car.yaw), Math.sin(car.yaw)]
      const [cr, sr] = [Math.cos(car.roll || 0), Math.sin(car.roll || 0)]
      const [cp, sp] = [Math.cos(car.pitch || 0), Math.sin(car.pitch || 0)]
      const g = a * cr - l * sr
      const m = a * sr + l * cr
      const y = m * sp + c * cp
      at[k].set(car.x + g * cy - y * sy, car.y + m * cp - c * sp, car.z + g * sy + y * cy, on)
      if (now.beat === 'rainbow') {
        rainbow(0.2 - hue(), ray)
        ink[k].set(ray[0], ray[1], ray[2], dark)
      } else {
        paint(ink[k], now.glow)
        ink[k].w = dark
      }
    }
    return true
  }
  const known = new WeakMap()
  const plain = {}
  /** The beat and the colour of a loadout: worked out once. */
  function worn(loadout) {
    const key = loadout ?? plain
    if (!known.has(key)) {
      const { beat } = full(key.flag)
      known.set(key, { beat, glow: colours(key.flag, key.skin).glow })
    }
    return known.get(key)
  }

  let waits = 0
  return {
    look,
    hang,
    road,
    /** The ghost of a time attack is made of ice: its flag has no light. */
    ghost: loadout => ({ ...loadout, ghost: true }),
    /** Before the rovers of a race are placed. */
    frame(cars, time) {
      racing = true
      field = cars
      clock = clockOf(time, host.race()?.countdown)
      const day = pack.light?.day
      dark = day?.dark ?? 0.3
      haze = day ? Math.min(1, day.mist / (0.2 + 0.8 * dark)) : 0
    },
    /** In the garage. True when a new picture is worth it: 30 a second are enough. */
    idle(dt, model) {
      racing = false
      dark = 0.35
      haze = 0
      clock = (clock + dt) % 3600
      const now = model?.root.userData.flag?.choice
      if (!now || calm()) return false
      if (!CLOTH[now.shape] && (now.beat === 'steady' || now.beat === 'off')) return false
      waits += dt
      if (waits < 0.03) return false
      waits = 0
      return true
    },
    /** Another flag on the rover in the garage, only to look at it. */
    show(raw, skin) {
      const flag = host.stage()?.model?.root.userData.flag
      const before = flag?.choice?.shape
      flag?.wear(raw, skin)
      // A streamer is much wider than a leaf. Move the detail camera only
      // for a new silhouette, keeping colour and glow previews still.
      if (pack.pit.view === 'flag' && host.screen() === 'style' && before !== flag?.choice?.shape)
        pack.pit.go('flag')
      pack.pit.redraw()
    },
  }
}
