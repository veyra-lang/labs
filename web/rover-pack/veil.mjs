// Nothing stands between the chase camera and your rover. A rival that would
// hide it, or that comes too near to the camera, dissolves as a whole: body,
// wheels, pennant, plates, fire, name. It goes in a fifth of a second as a fine
// grain, so nothing has to be sorted, the depth buffer stays right and the
// shadow on the road still tells where the rival is.
// Chase views only. The same treatment is needed when seeking in a
// large field, where several cars can sit directly inside the lens.

/** Leave out points in the grain of film, first of all, before any light is counted. */
const CUT = `uniform vec2 veil;
void main() {
  if(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))+veil.y)>=veil.x) discard;
`
/** The shader of a rover with holes. */
export const holes = fragment => fragment.replace('void main() {', CUT)

// Where one has to see your rover: three points across, three upwards.
const ACROSS = [-0.24, 0, 0.24]
const UP = [0.1, 0.36, 0.6]
/** A distance along one axis through a box: [enters, leaves], as shares of the way. */
const slab = (from, way, low, high, out) => {
  const d = Math.abs(way) < 1e-9 ? 1e-9 : way
  const a = (low - from) / d
  const b = (high - from) / d
  out[0] = Math.max(out[0], Math.min(a, b))
  out[1] = Math.min(out[1], Math.max(a, b))
}
const path = [0, 1]
/**
 * How many of the nine points of `mine` a rover at `other` hides from `eye`.
 * Both have x, y, z and yaw; box: half width, height, half length of the other.
 */
export function hidden(eye, mine, other, box) {
  const c = Math.cos(other.yaw)
  const s = Math.sin(other.yaw)
  const dx = eye.x - other.x
  const dz = eye.z - other.z
  const x = dx * c + dz * s
  const y = eye.y - other.y
  const z = dz * c - dx * s
  let count = 0
  for (const across of ACROSS) {
    const px = mine.x + Math.cos(mine.yaw) * across - other.x
    const pz = mine.z + Math.sin(mine.yaw) * across - other.z
    const wx = px * c + pz * s - x
    const wz = pz * c - px * s - z
    for (const up of UP) {
      path[0] = 0
      path[1] = 1
      slab(x, wx, -box.w, box.w, path)
      slab(y, mine.y + up - other.y - y, 0, box.h, path)
      slab(z, wz, -box.l, box.l, path)
      if (path[0] < path[1]) count++
    }
  }
  return count
}
/** Metres from the eye to the box of a rover. */
export function gap(eye, other, box) {
  const c = Math.cos(other.yaw)
  const s = Math.sin(other.yaw)
  const dx = eye.x - other.x
  const dz = eye.z - other.z
  const y = eye.y - other.y
  return Math.hypot(
    Math.max(0, Math.abs(dx * c + dz * s) - box.w),
    Math.max(0, y - box.h, -y),
    Math.max(0, Math.abs(dz * c - dx * s) - box.l),
  )
}
// A rival goes at the first number and comes back at the second, and who is gone
// counts as larger: so nobody flickers at the border.
const POINTS = [3, 1]
const METRES = [1.35, 1.7]
const SECONDS = 0.2

// The camera after the finish stands in front of the rover and beside it, 1 right or -1 left.
const STAND = { ahead: 1.81, beside: 1.09, up: 0.58 }
const ROVER = { w: 0.3, h: 0.7, l: 0.47 }
/** The side from which no other rover hides `car`; `usual` if it is free, or if both are equally bad. */
export function freeSide(car, others, usual) {
  const s = Math.sin(car.yaw)
  const c = Math.cos(car.yaw)
  const look = side => {
    const eye = {
      x: car.x + s * STAND.ahead + c * STAND.beside * side,
      y: car.y + STAND.up,
      z: car.z - c * STAND.ahead + s * STAND.beside * side,
    }
    let free = 9
    for (const o of others) {
      const far = gap(eye, o, ROVER)
      if (far > 4) continue
      // In the way: the farther from the camera, the smaller it is on the picture.
      if (far < 0.5 || hidden(eye, car, o, ROVER)) free = Math.min(free, far)
    }
    return free
  }
  return look(usual) >= look(-usual) ? usual : -usual
}

export function veil(host, pack) {
  const { T } = host
  const left = []
  let field = []
  let side = 0
  let eye = null
  let car = null
  let mine = -1
  let snap = false
  // Network corrections are local to one driver. Keep this separate from
  // the chase camera's hysteresis, including when switching model detail.
  const visible = i => (i === mine ? 1 : 1 - (field[i]?.netFade ?? 0))
  const old = pack.eye
  pack.eye = (camera, cars, me, cam, ...rest) => {
    const out = old?.(camera, cars, me, cam, ...rest)
    const race = host.race()
    const replay = cars.length > 31 && host.screen?.() === 'replay'
    const on =
      cam === 0 &&
      cars[me] &&
      race &&
      (replay || (!race.results && !race.watch && !(race.countdown > 3.02)))
    snap = !!replay && (rest[2] || mine !== me)
    eye = on ? camera.position : null
    car = cars[me]
    field = cars
    mine = me
    return out
  }

  /** Decided once when the view begins, then kept: the camera does not jump. */
  pack.side = (rover, begins, usual) => {
    if (begins || !side)
      side = freeSide(
        rover,
        field.filter((_, i) => i !== mine),
        usual,
      )
    return side
  }

  pack.veil = {
    /** How much is left of rover i, 0..1: its name, its fire and its lamps go with it. */
    left: i => (left[i] ?? 1) * visible(i),
    // The instance shader receives the same occlusion mask as an animated
    // rival. It can be in front of us during a cut or a promotion.
    batch(i, other, box, dt, cut) {
      const far = eye && i !== mine ? gap(eye, other, box) : Infinity
      if (far > 4.5) {
        left[i] = 1
        return visible(i)
      }
      const prev = left[i] ?? 1
      const phase = prev < 0.5 ? 1 : 0
      const goes = far < METRES[phase] || hidden(eye, car, other, box) >= POINTS[phase]
      left[i] = cut
        ? goes
          ? 0
          : 1
        : Math.max(0, Math.min(1, prev + ((goes ? -1 : 1) * dt) / SECONDS))
      return left[i] * visible(i)
    },
    /**
     * A second material for the rover at `root`, the same but with holes. It is
     * used only while the rover is in the way, so that the usual one stays free
     * of `discard`: that would cost time on phones, all the time.
     */
    over(root, material, { wheel, lid, hull }) {
      const box = { w: wheel.x + 0.05, h: lid.y + 0.06, l: Math.max(-hull.z0, hull.z1) + 0.07 }
      const boxes = [box, { w: box.w + 0.14, h: box.h + 0.1, l: box.l + 0.2 }]
      const kept = material.userData
      material.userData = {}
      const made = material.clone()
      material.userData = kept
      const value = new T.V2(1, 0)
      made.customProgramCacheKey = () => material.customProgramCacheKey() + '-veil'
      made.onBeforeCompile = (shader, renderer) => {
        material.onBeforeCompile(shader, renderer)
        shader.uniforms.veil = { value }
        shader.fragmentShader = holes(shader.fragmentShader)
      }
      // One small mesh of each sort, for the first picture behind the loading
      // screen: it builds the shaders. They are gone before the race begins.
      let first = new T.Group()
      const copies = []
      first.visible = false
      const sorts = new Set()
      root.traverse(o => {
        if (o.material !== material) return
        const sort = (o.isInstancedMesh ? 1 : 0) + (o.instanceColor ? 2 : 0)
        if (sorts.has(sort)) return
        sorts.add(sort)
        const m = sort ? new T.Instanced(o.geometry, made, 1) : new T.Mesh(o.geometry, made)
        if (sort > 1) m.instanceColor = o.instanceColor
        copies.push([m, o])
        first.add(m)
      })
      root.add(first)
      const place = { x: 0, y: 0, z: 0, yaw: 0 }
      let goes = false
      let rest = 1
      let open = false
      const dissolve = amount => {
        value.x = amount
        value.y = (value.y + 0.618) % 1
        return made
      }
      const pierce = o => {
        if (o.material === material) o.material = made
      }
      const mend = o => {
        if (o.material === made) o.material = material
      }
      return {
        // Damage preparation replaces the shell buffers after this material
        // is made. Reuse those final buffers: uploading the discarded shell
        // here would keep an extra geometry alive per rival per restart.
        prepare() {
          for (const [copy, source] of copies) copy.geometry = source.geometry
          copies.length = 0
        },
        // The single-mesh model shares the same precompiled material.
        // It is always outside the chase camera's occlusion zone.
        distant(i) {
          left[i] = 1
          const amount = visible(i)
          return amount < 1 ? dissolve(amount) : material
        },
        /** Before each picture; i: the number of the rover in the race. Returns what is left of it. */
        step(i, dt) {
          if (first?.parent) {
            for (const m of first.children) if (m.isInstancedMesh) m.dispose()
            root.remove(first)
            first = null
            copies.length = 0
          }
          if (!eye || i === mine) {
            goes = false
            rest = 1
          } else {
            place.x = root.position.x
            place.y = root.position.y
            place.z = root.position.z
            place.yaw = -root.rotation.y
            const far = gap(eye, place, box)
            const k = +goes
            // Far behind your rover it cannot hide anything.
            goes = far < METRES[k] || (far < 4.5 && hidden(eye, car, place, boxes[k]) >= POINTS[k])
            rest = snap
              ? goes
                ? 0
                : 1
              : Math.max(0, Math.min(1, rest + ((goes ? -1 : 1) * dt) / SECONDS))
          }
          left[i] = rest
          const amount = rest * visible(i)
          const holed = amount < 1
          if (holed) {
            dissolve(amount)
            // New parts may have come since the last picture, so look at all of them.
            root.traverse(pierce)
          } else if (open) root.traverse(mend)
          open = holed
          return amount
        },
        dispose() {
          root.traverse(mend)
          made.dispose()
        },
      }
    },
  }
}
