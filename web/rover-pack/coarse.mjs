// Rougher shapes for the shadow and for the reflection in the road.
//
// A dot of the shadow is one or two centimetres wide, and the reflection is
// small and shaken by the water. Bolts, treads and seams are lost in both, but
// each of them would be drawn again there. The picture itself keeps all of them.

const BODY = 'Chassis, optics and cargo tub'
const LID = 'Hinged cover and number plate'
const WHEELS = 'Six independently driven tires'
const LEGS = 'Independent dampers and drive arms'
//             phone  laptop  best
const LEAST = [0.03, 0.018, 0.012] // metres: pieces below this throw no shadow
const SIDES = [16, 24, 32] // of a wheel in the shadow
const FAR = 8 // metres from the camera: legs behind wheels throw no shadow

/** The triangles of a mesh without its small pieces: points and index alone. */
export function trim(position, index, least) {
  const up = new Int32Array(position.length / 3)
  for (let i = 0; i < up.length; i++) up[i] = i
  const root = i => {
    while (up[i] !== i) i = up[i] = up[up[i]]
    return i
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = root(index[i])
    up[root(index[i + 1])] = a
    up[root(index[i + 2])] = a
  }
  const box = new Float32Array(up.length * 6).fill(Infinity)
  for (let i = 0; i < index.length; i++) {
    const v = index[i]
    const r = root(v) * 6
    for (let c = 0; c < 3; c++) {
      box[r + c] = Math.min(box[r + c], position[v * 3 + c])
      box[r + 3 + c] = Math.min(box[r + 3 + c], -position[v * 3 + c])
    }
  }
  const size = v => {
    const r = root(v) * 6
    return Math.max(...[0, 1, 2].map(c => -box[r + 3 + c] - box[r + c]))
  }
  const to = new Int32Array(up.length).fill(-1)
  const points = []
  const list = []
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]]
    // Parts that came off are triangles without a size.
    if (a === b || b === c || size(a) < least) continue
    for (const v of [a, b, c]) {
      if (to[v] < 0) {
        to[v] = points.length / 3
        points.push(position[v * 3], position[v * 3 + 1], position[v * 3 + 2])
      }
      list.push(to[v])
    }
  }
  return { position: new Float32Array(points), index: list }
}

/** A plain drum as wide and as high as a wheel. The wheel turns around y. */
export function drum(position, sides) {
  let [r, low, high] = [0, Infinity, -Infinity]
  for (let i = 0; i < position.length; i += 3) {
    r = Math.max(r, Math.hypot(position[i], position[i + 2]))
    low = Math.min(low, position[i + 1])
    high = Math.max(high, position[i + 1])
  }
  const points = []
  const index = []
  for (let k = 0; k < sides; k++) {
    const a = (k / sides) * Math.PI * 2
    points.push(r * Math.sin(a), low, r * Math.cos(a), r * Math.sin(a), high, r * Math.cos(a))
    const [p, q] = [k * 2, ((k + 1) % sides) * 2]
    index.push(p, q, q + 1, p, q + 1, p + 1)
    if (k > 1) index.push(0, k * 2, k * 2 - 2, 1, k * 2 - 1, k * 2 + 1)
  }
  return { position: new Float32Array(points), index }
}

/** Swaps the shapes for a pass and puts them back. */
export function coarse(T) {
  let list = [] // { mesh, shade, mirror, fine, legs }
  let hidden = [] // mesh, was it visible
  const made = new Set()
  let pass = null

  function shape({ position, index }) {
    const g = new T.Geometry()
    g.setAttribute('position', new T.Attribute(position, 3))
    g.setIndex(index)
    made.add(g)
    return g
  }
  const points = g => g.attributes.position.array
  const faces = g => g.index.array.subarray(0, Math.min(g.index.count, g.drawRange.count))
  const lean = (g, least) => {
    const t = trim(points(g), faces(g), least)
    // Not worth a second buffer when nearly all of it stays.
    return t.index.length < 0.85 * faces(g).length ? shape(t) : null
  }

  return {
    /** Rovers of a race. `low(loadout)` gives { body, lid, tire, leg } with the fewest details. */
    rovers(models, players, me, quality, low) {
      models.forEach((model, i) => {
        const find = name => model.root.getObjectByName(name)
        const own = i === me ? low(players[i].loadout) : {}
        for (const g of Object.values(own)) if (g) made.add(g)
        for (const [name, key] of [
          [BODY, 'body'],
          [LID, 'lid'],
          [WHEELS, 'tire'],
          [LEGS, 'leg'],
        ]) {
          const mesh = find(name)
          if (!mesh?.geometry.index) continue
          const from = own[key] ?? mesh.geometry
          const shade =
            key === 'tire'
              ? shape(drum(points(from), SIDES[quality]))
              : (lean(from, LEAST[quality]) ?? own[key] ?? null)
          const root = key === 'leg' ? model.root : null
          list.push({ mesh, shade, mirror: own[key] ?? null, fine: null, legs: root })
        }
      })
    },
    /** People, and the lumps of snow and mud on the wheels, which the reflection leaves out. */
    others(root) {
      root.traverse(mesh => {
        const { low } = mesh.userData
        if (low) made.add(low)
        if (low) list.push({ mesh, shade: null, mirror: low, fine: null, legs: null })
        if (/^Packed tread/.test(mesh.name)) hidden.push(mesh, true)
      })
    },
    /** 'shade' or 'mirror' before the pass, null after it. */
    use(next, camera) {
      if (next === pass) return
      if (pass === 'mirror')
        for (let i = 0; i < hidden.length; i += 2) hidden[i].visible = hidden[i + 1]
      if (next === 'mirror')
        for (let i = 0; i < hidden.length; i += 2) {
          hidden[i + 1] = hidden[i].visible
          hidden[i].visible = false
        }
      if (pass)
        for (const one of list) {
          if (one.fine) one.mesh.geometry = one.fine
          one.fine = null
          if (one.legs) one.mesh.castShadow = true
        }
      pass = next
      if (!next) return
      for (const one of list) {
        const { mesh, legs } = one
        if (legs && next === 'shade' && camera)
          mesh.castShadow = camera.position.distanceToSquared(legs.position) < FAR * FAR
        // A body with a piece cut out of it shows the hole.
        if (!one[next] || mesh.geometry.userData.open) continue
        one.fine = mesh.geometry
        mesh.geometry = one[next]
      }
    },
    /** All shapes that are drawn in place of others. */
    get shapes() {
      return list
    },
    clear() {
      this.use(null)
      for (const g of made) g.dispose()
      made.clear()
      list = []
      hidden = []
    },
  }
}
