// Rougher shapes for the shadow and for the reflection in the road.
//
// A dot of the shadow is one or two centimetres wide, and the reflection is
// small and shaken by the water. Bolts, treads and seams are lost in both, but
// each of them would be drawn again there. The picture itself keeps all of them.

const BODY = 'Chassis, optics and cargo tub'
const LID = 'Hinged cover and number plate'
const WHEELS = 'Six independently driven tires'
const MAST = 'Flexible mast'
const LEGS = 'Independent dampers and drive arms'
//             phone  laptop  best
const LEAST = [0.03, 0.018, 0.012] // metres: pieces below this throw no shadow
const SIDES = [16, 24, 32] // of a wheel in the shadow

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
    return Math.max(-box[r + 3] - box[r], -box[r + 4] - box[r + 1], -box[r + 5] - box[r + 2])
  }
  const to = new Int32Array(up.length).fill(-1)
  const points = []
  const list = []
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]]
    // Parts that came off are triangles without a size.
    if (a === b || b === c || size(a) < least) continue
    for (let j = i; j < i + 3; j++) {
      const v = index[j]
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

/** Points and triangles of several meshes in one. Each: { position, index, at }, `at` = 16 numbers or none. */
export function join(list) {
  const position = []
  const index = []
  for (const { position: p, index: faces, at } of list) {
    const from = position.length / 3
    for (let k = 0; k < p.length; k += 3) {
      const [x, y, z] = [p[k], p[k + 1], p[k + 2]]
      if (!at) position.push(x, y, z)
      else
        for (let c = 0; c < 3; c++)
          position.push(at[c] * x + at[c + 4] * y + at[c + 8] * z + at[c + 12])
    }
    for (const v of faces) index.push(v + from)
  }
  return { position: new Float32Array(position), index }
}

/** Swaps the shapes for a pass and puts them back. */
export function coarse(T) {
  let hulls = [] // { body, lid, legs, mast, shut, bare, top }
  let list = [] // { mesh, shade, mirror }
  let hidden = [] // mesh, was it visible: not in the reflection
  const made = new Set()
  const swapped = [] // mesh, its own geometry
  const dark = [] // meshes that throw no shadow in this pass
  let pass = null

  function shape({ position, index }) {
    const g = new T.Geometry()
    g.setAttribute('position', new T.Attribute(position, 3))
    g.setIndex(index)
    made.add(g)
    return g
  }
  const swap = (mesh, geometry) => {
    if (!geometry) return
    swapped.push(mesh, mesh.geometry)
    mesh.geometry = geometry
  }
  const quiet = mesh => {
    if (!mesh?.castShadow) return
    dark.push(mesh)
    mesh.castShadow = false
  }
  // The lid lies on the body: its shadow is a part of that of the body.
  const closed = ({ visible, position: p, quaternion: q }) =>
    visible &&
    Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z) < 0.002 &&
    Math.abs(q.x) + Math.abs(q.y) + Math.abs(q.z) < 0.002

  return {
    /** Rovers of a race. `low(loadout)` gives { body, lid, tire, leg } with the fewest details. */
    rovers(models, players, me, quality, low) {
      models.forEach((model, i) => {
        const find = name => model.root.getObjectByName(name)
        const [body, lid, tires, legs] = [BODY, LID, WHEELS, LEGS].map(find)
        if (!body || !lid || !tires || !legs) return
        const own = i === me ? low(players[i].loadout) : {}
        for (const g of Object.values(own)) if (g) made.add(g)
        const cut = (mesh, simple) => {
          const g = simple ?? mesh.geometry
          const faces = g.index.array.subarray(0, Math.min(g.index.count, g.drawRange.count))
          return trim(g.attributes.position.array, faces, LEAST[quality])
        }
        const [hull, top, leg] = [cut(body, own.body), cut(lid, own.lid), cut(legs, own.leg)]
        // The legs stand still in the shadow, behind the wheels.
        const under = Array.from({ length: legs.count }, (_, k) => ({
          ...leg,
          at: legs.instanceMatrix.array.subarray(k * 16, k * 16 + 16),
        }))
        const wheel = (own.tire ?? tires.geometry).attributes.position.array
        hulls.push({
          body,
          lid,
          legs,
          tires,
          mast: i === me ? null : find(MAST),
          shut: shape(join([hull, top, ...under])),
          bare: shape(join([hull, ...under])),
          top: shape(top),
        })
        list.push({ mesh: tires, shade: shape(drum(wheel, SIDES[quality])), mirror: own.tire })
        list.push({ mesh: body, mirror: own.body })
        list.push({ mesh: lid, mirror: own.lid })
        list.push({ mesh: legs, mirror: own.leg })
      })
    },
    distant(mesh, body) {
      const model = hulls.find(item => item.body === body)
      if (!model) return
      // One distant rover also casts just one shadow, including its wheels.
      const { tires, shut } = model
      const disk = drum(tires.geometry.attributes.position.array, 12)
      const rollers = Array.from({ length: tires.count }, (_, k) => ({
        ...disk,
        at: tires.instanceMatrix.array.subarray(k * 16, k * 16 + 16),
      }))
      const solid = { position: shut.attributes.position.array, index: shut.index.array }
      list.push({ mesh, shade: shape(join([solid, ...rollers])) })
    },
    /** The reflection leaves out the lumps of snow and mud on the wheels. */
    others(root) {
      root.traverse(mesh => {
        if (/^Packed tread/.test(mesh.name)) hidden.push(mesh, true)
      })
    },
    /** 'shade' or 'mirror' before the pass, null after it. */
    use(next) {
      if (next === pass) return
      this.gridPass?.(next)
      while (swapped.length) {
        const own = swapped.pop()
        swapped.pop().geometry = own
      }
      while (dark.length) dark.pop().castShadow = true
      if (pass === 'mirror')
        for (let i = 0; i < hidden.length; i += 2) hidden[i].visible = hidden[i + 1]
      pass = next
      if (next === 'mirror')
        for (let i = 0; i < hidden.length; i += 2) {
          hidden[i + 1] = hidden[i].visible
          hidden[i].visible = false
        }
      if (!next) return
      for (let i = 0; i < list.length; i++) {
        const one = list[i]
        // A body with a piece cut out of it shows the hole.
        if (!one.mesh.geometry.userData.open) swap(one.mesh, one[next])
      }
      if (next !== 'shade') return
      for (let i = 0; i < hulls.length; i++) {
        const { body, lid, legs, mast, shut, bare, top } = hulls[i]
        quiet(mast)
        if (body.geometry.userData.open) continue
        quiet(legs)
        if (closed(lid)) {
          swap(body, shut)
          quiet(lid)
        } else {
          swap(body, bare)
          swap(lid, top)
        }
      }
    },
    /** All shapes that are drawn in place of others. */
    get shapes() {
      return made
    },
    clear() {
      this.use(null)
      this.gridPass = null
      for (const g of made) g.dispose()
      made.clear()
      list = []
      hulls = []
      hidden = []
    },
  }
}
