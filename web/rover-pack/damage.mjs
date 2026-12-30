// Dents, scratches, bent and lost parts on the model of a rover.
//
// The numbers come from wreck.mjs (or from saved damage). Here the body gets
// fine enough points once, at its first dent, and then every dent pushes them
// in where the blow was. It works on any body: a blow looks for the nearest
// skin itself, lidar and bumper are found by their place.
import { PIECES, tidy } from './wreck.mjs'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const COURIER = {
  id: 'courier',
  mast: { y: 0.611, z: -0.248, r: 0.086 },
  lid: { y: 0.58, z0: -0.15, z1: 0.38 },
  pennant: [-0.25, 0.51, -0.076],
}

/** Half sizes, weight and middle of the parts that fly, for the yard. Plain numbers. */
export const FLIERS = [
  {
    name: 'pennant',
    type: 'box',
    half: [0.03, 0.26, 0.03],
    mass: 0.12,
    of: 'plastic',
    hop: 0.3,
    at: [-0.25, 0.77, -0.076],
  },
  {
    name: 'lidar',
    type: 'can',
    half: [0.08, 0.095, 0.08],
    r0: 0.084,
    r1: 0.055,
    mass: 0.7,
    of: 'metal',
    hop: 0.3,
    at: [0, 0.66, -0.248],
  },
  {
    name: 'plate',
    type: 'box',
    half: [0.066, 0.032, 0.008],
    mass: 0.06,
    of: 'plastic',
    hop: 0.4,
    at: [0, 0.642, 0.031],
  },
  {
    name: 'bumper',
    type: 'box',
    half: [0.204, 0.078, 0.014],
    mass: 0.8,
    of: 'plastic',
    hop: 0.35,
    at: [0, 0.244, 0.385],
  },
]
// Parts from the garage. `take` finds their models by name, see parts/kit.mjs.
const pipes = { type: 'box', half: [0.035, 0.12, 0.035], mass: 0.8, of: 'metal', hop: 0.3 }
export const SPARES = [
  {
    name: 'wing',
    has: b => b.wing > 0,
    take: /^(wing|lip)$/,
    breaks: 6,
    where: 'rear lid',
    type: 'box',
    half: [0.22, 0.05, 0.05],
    mass: 1.2,
    of: 'plastic',
    hop: 0.35,
    at: [0, 0.72, 0.36],
  },
  {
    name: 'kit-front',
    has: b => b.kit > 0,
    take: /^(bumper-front|splitter)$/,
    breaks: 6.4,
    where: 'front',
    type: 'box',
    half: [0.2, 0.06, 0.03],
    mass: 1.3,
    of: 'metal',
    hop: 0.3,
    at: [0, 0.24, -0.43],
  },
  {
    name: 'engine-left',
    has: b => b.engine === 'v8',
    take: /^exhaust-left$/,
    breaks: 5.4,
    where: 'left',
    at: [-0.25, 0.4, 0.2],
    ...pipes,
  },
  {
    name: 'engine-right',
    has: b => b.engine === 'v8' || b.engine === 'diesel',
    take: /^(exhaust|stack)-right$/,
    breaks: 5.4,
    where: 'right',
    at: [0.25, 0.4, 0.2],
    ...pipes,
  },
]
FLIERS.push(...SPARES)
/** What of a build can come off, for the rules in wreck.mjs. */
export const sparesOf = build => (build ? SPARES.filter(p => p.has(build)) : [])

/**
 * Which of these parts a kind of rover has, and where their middle is. Plain
 * numbers for the shared race. `m` = mounts(loadout) of kinds.mjs or nothing.
 */
export function fitOf(m) {
  if (!m || m.id === 'courier') return FLIERS.map(f => f.at)
  return FLIERS.map(f => {
    if (f.name === 'pennant') return [m.pennant[0], m.pennant[1] + 0.26, m.pennant[2]]
    if (f.name === 'lidar') return m.mast.r ? [0, m.mast.y + 0.05, m.mast.z] : null
    if (f.name === 'plate') return [0, m.lid.y + 0.033, (m.lid.z0 + m.lid.z1) / 2]
    if (f.name === 'wing') return [0, m.lid.y + 0.1, m.rear.z - 0.03]
    if (f.name === 'kit-front') return [0, f.at[1], m.nose.z - 0.04]
    return f.take ? f.at : null
  })
}

// ---- a fixed noise in three directions ----
const hash = (x, y, z) => {
  let t = Math.imul(x * 374761393 + y * 668265263 + z * 1440662683, 1274126177)
  t = Math.imul(t ^ (t >>> 15), 2246822519)
  return ((t ^ (t >>> 13)) >>> 0) / 4294967296
}
function noise(x, y, z) {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const k = Math.floor(z)
  // Straight between the points of the grid: that gives folds with sharp edges.
  const a = x - i
  const b = y - j
  const c = z - k
  let sum = 0
  for (let q = 0; q < 8; q++) {
    const w = (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c)
    sum += w * hash(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))
  }
  return sum - 0.5
}

/** Saved damage in the shape of the running numbers of wreck.mjs. */
export function marksOf(value) {
  const data = tidy(value)
  const hits = data?.hits ?? []
  const state = new Float32Array(Math.max(1, hits.length) * 8)
  hits.forEach((h, k) => {
    const a = (h[3] / 180) * Math.PI
    state.set(
      [
        h[0] / 100,
        h[1] / 100,
        h[2] / 100,
        -Math.sin(a),
        h[1] > 54 ? -1 : 0,
        Math.cos(a),
        h[4],
        h[5],
      ],
      k * 8,
    )
  })
  return { many: hits.length, at: 0, size: 8, state }
}

/** Give a mesh fine triangles where it can be dented. Cuts by length only, so no cracks open. */
function refine(T, geometry, most) {
  const names = Object.keys(geometry.attributes)
  const sizes = names.map(n => geometry.attributes[n].itemSize)
  const width = sizes.reduce((a, b) => a + b, 0)
  const count = geometry.attributes.position.count
  const data = []
  // All attributes of a point in one row, position first.
  names.sort((a, b) => (b === 'position') - (a === 'position'))
  const order = names.map(n => geometry.attributes[n])
  for (let i = 0; i < count; i++)
    for (const a of order) for (let c = 0; c < a.itemSize; c++) data.push(a.getComponent(i, c))
  const index = Array.from(geometry.index.array)
  const badge = geometry.userData.badgeStart ?? index.length
  const regions = geometry.attributes.finish
  const from = order.indexOf(regions)
  let skip = 0
  for (let k = 0; k < from; k++) skip += order[k].itemSize
  let list = []
  const rest = []
  for (let i = 0; i < index.length; i += 3) {
    const region = Math.round(data[index[i] * width + skip + 3])
    // Only painted walls, the lid and the cladding bend.
    if (i < badge && region <= 2) list.push(index[i], index[i + 1], index[i + 2])
    else rest.push(index[i], index[i + 1], index[i + 2])
  }
  const long = (a, b) => {
    const x = data[a * width] - data[b * width]
    const y = data[a * width + 1] - data[b * width + 1]
    const z = data[a * width + 2] - data[b * width + 2]
    return x * x + y * y + z * z > most * most
  }
  const cut = new Map()
  const middle = (a, b) => {
    const key = a < b ? a * 1048576 + b : b * 1048576 + a
    let m = cut.get(key)
    if (m === undefined) {
      m = data.length / width
      for (let c = 0; c < width; c++) data.push((data[a * width + c] + data[b * width + c]) / 2)
      cut.set(key, m)
    }
    return m
  }
  for (let turn = 0; turn < 5; turn++) {
    const next = []
    let any = false
    for (let i = 0; i < list.length; i += 3) {
      const a = list[i]
      const b = list[i + 1]
      const c = list[i + 2]
      const ab = long(a, b) ? middle(a, b) : -1
      const bc = long(b, c) ? middle(b, c) : -1
      const ca = long(c, a) ? middle(c, a) : -1
      const many = (ab >= 0) + (bc >= 0) + (ca >= 0)
      if (!many) next.push(a, b, c)
      else {
        any = true
        if (many === 3) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
        else if (many === 1) {
          if (ab >= 0) next.push(a, ab, c, ab, b, c)
          else if (bc >= 0) next.push(b, bc, a, bc, c, a)
          else next.push(c, ca, b, ca, a, b)
        } else if (ab < 0) next.push(c, ca, bc, ca, a, b, ca, b, bc)
        else if (bc < 0) next.push(a, ab, ca, ab, b, c, ab, c, ca)
        else next.push(b, bc, ab, bc, c, a, bc, a, ab)
      }
    }
    list = next
    if (!any || list.length > 90000) break
  }
  const out = new T.Geometry()
  const n = data.length / width
  let start = 0
  for (const [k, a] of order.entries()) {
    const array = new Float32Array(n * a.itemSize)
    for (let i = 0; i < n; i++)
      for (let c = 0; c < a.itemSize; c++) array[i * a.itemSize + c] = data[i * width + start + c]
    out.setAttribute(names[k], new T.Attribute(array, a.itemSize))
    start += a.itemSize
  }
  // The number plate must stay at the end of the list.
  const plates = geometry.userData.badgeStart === undefined ? 0 : index.length - badge
  const all = list.concat(rest)
  out.setIndex(new T.Attribute(n < 65535 ? new Uint16Array(all) : new Uint32Array(all), 1))
  Object.assign(out.userData, geometry.userData)
  if (plates) out.userData.badgeStart = all.length - plates
  return out
}

/** Separate pieces of a mesh: which triangles hang together, and their box. */
function islands(geometry) {
  const index = geometry.index.array
  const p = geometry.attributes.position.array
  const up = new Int32Array(p.length / 3).map((_, i) => i)
  const root = i => {
    while (up[i] !== i) i = up[i] = up[up[i]]
    return i
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = root(index[i])
    up[root(index[i + 1])] = a
    up[root(index[i + 2])] = a
  }
  const found = new Map()
  for (let i = 0; i < index.length; i += 3) {
    const r = root(index[i])
    let g = found.get(r)
    if (!g) found.set(r, (g = { faces: [], min: [9, 9, 9], max: [-9, -9, -9] }))
    g.faces.push(i)
    for (let q = 0; q < 3; q++)
      for (let c = 0; c < 3; c++) {
        const v = p[index[i + q] * 3 + c]
        if (v < g.min[c]) g.min[c] = v
        if (v > g.max[c]) g.max[c] = v
      }
  }
  return [...found.values()]
}

/** Dents and scratches of one mesh. */
function shell(T, mesh, fine) {
  let base = null
  let normal = null
  let old = null
  function prepare() {
    old = mesh.geometry
    const g = refine(T, old, fine)
    base = Float32Array.from(g.attributes.position.array)
    normal = Float32Array.from(g.attributes.normal.array)
    g.setAttribute('hurt', new T.Attribute(new Float32Array((base.length / 3) * 4), 4))
    g.boundingSphere = old.boundingSphere?.clone() ?? null
    mesh.geometry = g
    old.dispose()
  }
  const D = new Float64Array(3)
  /** Depth at a point. Writes the direction to D, returns how much is scraped and creased. */
  const out = { dent: 0, scrape: 0, crease: 0 }
  function push(hits, x, y, z) {
    D[0] = D[1] = D[2] = 0
    out.dent = out.scrape = out.crease = 0
    for (const h of hits) {
      const dx = x - h.x
      const dy = y - h.y
      const dz = z - h.z
      if (Math.abs(dx) > h.far || Math.abs(dy) > h.far || Math.abs(dz) > h.far) continue
      const along = dx * h.nx + dy * h.ny + dz * h.nz
      const lx = dx - along * h.nx
      const ly = dy - along * h.ny
      const lz = dz - along * h.nz
      if (h.kind) {
        // A scrape is long the way the rover drives and narrow across.
        const q =
          (lz * lz) / (h.long * h.long) +
          (lx * lx + ly * ly) / (h.wide * h.wide) +
          (along * along) / 0.013
        if (q > 1) continue
        const f = (1 - q) * (1 - q)
        out.scrape = Math.max(out.scrape, h.t * Math.min(1, 1.7 * (1 - q)))
        const deep = 0.006 * h.t * f
        D[0] += h.nx * deep
        D[1] += h.ny * deep
        D[2] += h.nz * deep
        continue
      }
      const q = (lx * lx + ly * ly + lz * lz + along * along * 0.3) / (h.wide * h.wide)
      if (q > 1) continue
      // Sheet metal folds: a rim with corners, a flat floor, creases across it.
      const n1 = noise(x * 9 + 7, y * 9, z * 9)
      const r = Math.sqrt(q) * (1 + n1 * 0.7)
      const f = clamp((1 - r) * 1.7)
      if (!f) continue
      const fold = 1 - Math.abs(noise(x * 21, y * 21 + 3, z * 21)) * 4
      const deep = h.deep * (f * 0.86 + (1 - q) * 0.14 + Math.min(f, 0.5) * h.t * fold * 0.5)
      D[0] += h.nx * deep
      D[1] += h.ny * deep
      D[2] += h.nz * deep
      out.dent = Math.max(out.dent, f * (0.35 + 0.65 * h.t))
      out.crease = Math.max(out.crease, f * h.t * clamp(fold))
    }
    const l = Math.hypot(D[0], D[1], D[2])
    if (l > 0.075) for (let c = 0; c < 3; c++) D[c] *= 0.075 / l
  }
  /** Where the blow meets the skin of this body. */
  function land(hit) {
    let best = -1
    let least = 1e9
    for (let i = 0; i < base.length; i += 3) {
      const facing = normal[i] * hit.nx + normal[i + 1] * hit.ny + normal[i + 2] * hit.nz
      if (facing > -0.35) continue
      const dx = base[i] - hit.x
      const dy = base[i + 1] - hit.y
      const dz = base[i + 2] - hit.z
      const along = dx * hit.nx + dy * hit.ny + dz * hit.nz
      const d = dx * dx + dy * dy + dz * dz - along * along * 0.8
      if (d < least) {
        least = d
        best = i
      }
    }
    // A blow on the box does not bend the lid far above it.
    if (best < 0 || least > 0.014) return null
    hit.x = base[best]
    hit.y = base[best + 1]
    hit.z = base[best + 2]
    return hit
  }
  /** One mark of the rules as a dent of this body, or null. */
  function read(s, o) {
    let nx = s[o + 3]
    let ny = s[o + 4]
    let nz = s[o + 5]
    // Slightly towards the middle, so that corners fold in.
    const mid = 0.9
    nx -= s[o] * mid
    ny -= (s[o + 1] - 0.36) * mid * 0.6
    nz -= s[o + 2] * mid * 0.6
    const l = Math.hypot(nx, ny, nz) || 1
    const t = s[o + 6] / 100
    const kind = s[o + 7]
    // Even a small mark can be seen from the camera behind the rover.
    const show = Math.sqrt(t)
    const wide = kind ? 0.034 + 0.05 * show : 0.07 + 0.155 * show
    return land({
      x: s[o],
      // Walls touch the sill between the wheels. The paint above it shows the mark.
      y: Math.max(s[o + 1], 0.29 + 0.07 * t),
      z: s[o + 2],
      nx: nx / l,
      ny: ny / l,
      nz: nz / l,
      t: kind ? 0.4 + 0.6 * show : show,
      kind,
      wide,
      long: 0.13 + 0.25 * show,
      deep: 0.008 + 0.066 * (0.5 * t + 0.5 * show),
      far: kind ? 0.38 : wide * 1.9,
    })
  }
  let bent = null
  let known = new Map()
  const hits = []
  const zones = []
  return {
    mesh,
    /** 1 = as damaged, 0 = whole. For the repair in the garage. */
    ease(f) {
      if (!base) return
      if (!f) known = new Map()
      const g = mesh.geometry
      const names = ['position', 'normal', 'hurt']
      bent ??= names.map(n => Float32Array.from(g.attributes[n].array))
      const whole = [base, normal, null]
      names.forEach((n, k) => {
        const to = g.attributes[n].array
        const a = whole[k]
        const b = bent[k]
        for (let i = 0; i < to.length; i++) to[i] = a ? a[i] + (b[i] - a[i]) * f : b[i] * f
        g.attributes[n].needsUpdate = true
      })
    },
    prepare,
    apply(marks) {
      bent = null
      if (!marks.many && !base) return
      if (!base) prepare()
      // Hits are looked up by their numbers: only what changed is worked out again.
      const s = marks.state
      const before = known
      known = new Map()
      hits.length = zones.length = 0
      for (let k = 0; k < marks.many; k++) {
        const o = marks.at + k * marks.size
        const key = s.subarray(o, o + marks.size).join()
        let hit = before.get(key)
        if (hit === undefined) {
          hit = read(s, o)
          if (hit) zones.push(hit)
        }
        known.set(key, hit)
        if (hit) hits.push(hit)
      }
      for (const [key, hit] of before) if (hit && !known.has(key)) zones.push(hit)
      if (!zones.length) return
      const g = mesh.geometry
      const p = g.attributes.position.array
      const q = g.attributes.normal.array
      const m = g.attributes.hurt.array
      const e = 0.004
      for (let i = 0, k = 0; i < base.length; i += 3, k += 4) {
        const x = base[i]
        const y = base[i + 1]
        const z = base[i + 2]
        let near = false
        for (let c = 0; c < zones.length && !near; c++) {
          const h = zones[c]
          near = Math.abs(x - h.x) < h.far && Math.abs(y - h.y) < h.far && Math.abs(z - h.z) < h.far
        }
        if (!near) continue
        push(hits, x, y, z)
        const dx = D[0]
        const dy = D[1]
        const dz = D[2]
        m[k] = out.dent
        m[k + 1] = out.scrape
        m[k + 2] = out.crease
        p[i] = x + dx
        p[i + 1] = y + dy
        p[i + 2] = z + dz
        let nx = normal[i]
        let ny = normal[i + 1]
        let nz = normal[i + 2]
        if (dx * dx + dy * dy + dz * dz > 1e-8) {
          // Turn the normal by the slope of the dent: n - grad(D . n).
          const dot = dx * nx + dy * ny + dz * nz
          const ax = nx
          const ay = ny
          const az = nz
          push(hits, x + e, y, z)
          const gx = (D[0] * ax + D[1] * ay + D[2] * az - dot) / e
          push(hits, x, y + e, z)
          const gy = (D[0] * ax + D[1] * ay + D[2] * az - dot) / e
          push(hits, x, y, z + e)
          const gz = (D[0] * ax + D[1] * ay + D[2] * az - dot) / e
          nx -= gx
          ny -= gy
          nz -= gz
          const l = Math.hypot(nx, ny, nz) || 1
          nx /= l
          ny /= l
          nz /= l
        }
        q[i] = nx
        q[i + 1] = ny
        q[i + 2] = nz
      }
      g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true
      g.attributes.hurt.needsUpdate = true
    },
  }
}

const LID = 'Hinged cover and number plate'
const BODY = 'Chassis, optics and cargo tub'
const MAST = 'Flexible mast'

/**
 * Damage on one rover model. `mounts` says where its parts sit (kinds.mjs),
 * nothing for the rover of today. quality 0 phone, 1 laptop, 2 best.
 */
export function dents(
  host,
  model,
  { quality = 1, hero = false, mounts = null, ready = false } = {},
) {
  const { T } = host
  const root = model.root
  const find = name => root.getObjectByName(name)
  const lid = find(LID)
  const body = find(BODY)
  const mast = find(MAST)
  const parcel = find('Parcel with tie downs')
  const fine = quality < 1 ? (hero ? 0.05 : 0.08) : hero ? 0.028 : 0.045
  const skins = [body, lid].filter(Boolean).map(m => shell(T, m, fine))
  // In a race the finer body is made while the stage is built, not at the first hit.
  if (ready) for (const s of skins) s.prepare()
  const places = mounts ?? COURIER
  const foot = mast?.position.clone()
  const pieces = {} // name -> { mesh, home, pivot }
  const away = new Set()
  let seen = ''
  let marks = null
  let stress = () => 0
  let gone = []
  const Q = new T.Quat()
  const turn = new T.Quat()
  const axis = new T.V3()
  const lean = new T.V3()

  /** Cut a part out of the body, so that it can tilt and fly. */
  function split(name) {
    if (pieces[name]) return pieces[name]
    if (!body) return null
    const g = body.geometry
    let inside
    if (name === 'lidar') {
      const m = places.mast
      if (!m?.r) return null
      const r = m.r + 0.016
      inside = b =>
        b.min[1] > m.y - 0.05 &&
        b.min[0] > -r &&
        b.max[0] < r &&
        b.min[2] > m.z - r &&
        b.max[2] < m.z + r
    } else if (name === 'bumper') {
      if (places.id !== 'courier') return null
      inside = b => b.min[2] > 0.366 && b.min[1] > 0.155 && b.max[1] < 0.335
    } else return null
    const index = g.index.array
    const faces = islands(g)
      .filter(inside)
      .flatMap(b => b.faces)
    if (!faces.length) return null
    const list = []
    for (const i of faces) {
      list.push(index[i], index[i + 1], index[i + 2])
      index[i] = index[i + 1] = index[i + 2] = 0
    }
    g.index.needsUpdate = true
    // Only the points it needs.
    const to = new Map()
    for (const i of list) if (!to.has(i)) to.set(i, to.size)
    const part = new T.Geometry()
    for (const [key, a] of Object.entries(g.attributes)) {
      const size = a.itemSize
      const array = new Float32Array(to.size * size)
      for (const [i, k] of to)
        for (let c = 0; c < size; c++) array[k * size + c] = a.getComponent(i, c)
      part.setAttribute(key, new T.Attribute(array, size))
    }
    part.setIndex(list.map(i => to.get(i)))
    const mesh = new T.Mesh(part, body.material)
    mesh.name = 'Loose ' + name
    mesh.castShadow = mesh.receiveShadow = true
    body.parent.add(mesh)
    const pivot = name === 'lidar' ? [0, places.mast.y - 0.02, places.mast.z] : [0.17, 0.25, 0.375]
    return (pieces[name] = { mesh, home: body.parent, pivot })
  }
  /** The number plate is the end of the triangles of the lid. */
  function plate() {
    if (pieces.plate) return pieces.plate
    const from = lid?.geometry.userData.badgeStart
    if (from === undefined) return null
    const g = lid.geometry
    const mesh = new T.Mesh(g.clone(), lid.material)
    mesh.geometry.setDrawRange(from, Infinity)
    mesh.geometry.boundingSphere = null
    mesh.name = 'Loose plate'
    mesh.castShadow = mesh.receiveShadow = true
    return (pieces.plate = { mesh, home: null })
  }
  function pennant() {
    if (!mast) return null
    return (pieces.pennant ??= { mesh: mast, home: mast.parent, pivot: null, own: true })
  }
  /** A part of the garage: a copy flies, the ones on the rover are hidden. */
  function spare({ name, take }) {
    const part = model.kit?.parts?.find(p => take.test(p.name))
    const mesh = part && model.kit.piece(part.name)
    if (!mesh) return null
    mesh.castShadow = true
    return (pieces[name] = { mesh, home: null })
  }
  /** Take parts of the garage off or put them back. */
  function strip({ take }, off) {
    for (const p of model.kit?.parts ?? []) if (take.test(p.name)) model.kit.hide(p.name, off)
  }
  function piece(name) {
    if (pieces[name]) return pieces[name]
    if (name === 'pennant') return pennant()
    if (name === 'plate') return plate()
    const own = SPARES.find(s => s.name === name)
    return own ? spare(own) : split(name)
  }

  /** Which way the strongest blows went: bent parts lean there. */
  function side() {
    lean.set(0, 0, 0)
    if (marks)
      for (let k = 0; k < marks.many; k++) {
        const o = marks.at + k * marks.size
        const w = marks.state[o + 6] * (marks.state[o + 7] ? 0.2 : 1)
        lean.x += marks.state[o + 3] * w
        lean.z += marks.state[o + 5] * w
      }
    if (lean.lengthSq() < 1e-6) lean.set(0.4, 0, 1)
    lean.normalize()
    // Lean along (x, z) = turn about (z, 0, -x).
    axis.set(lean.z, 0, -lean.x)
  }
  function tilt(mesh, pivot, angle) {
    Q.setFromAxisAngle(axis, angle)
    mesh.quaternion.copy(Q)
    lean.set(...pivot).applyQuaternion(Q)
    mesh.position.set(pivot[0] - lean.x, pivot[1] - lean.y, pivot[2] - lean.z)
  }

  /** After the model moved: hide what is gone, bend what is bent. */
  function after() {
    if (!marks) return
    const off = k => stress(k) >= 1 || gone.includes(PIECES[k])
    // 2 = it was gone before the race. A lid lost in the race flies by itself.
    if (lid && stress(0) >= 2) lid.visible = false
    const ajar = stress(0) < 1 ? clamp((stress(0) - 0.25) * 1.4, 0, 1) : 0
    if (lid && ajar > 0) {
      // A lid that nearly came off sits crooked, one side up. Seen from behind.
      side()
      const way = lean.x < 0 ? -1 : 1
      turn.set(-ajar * 0.035, way * ajar * 0.05, way * ajar * 0.06, 1).normalize()
      lid.quaternion.premultiply(turn)
      const at = places.lid
      lean.set(0, at.y, (at.z0 + at.z1) / 2)
      lid.position.sub(lean).applyQuaternion(turn).add(lean)
      lid.position.y += ajar * 0.022
      if (parcel) parcel.visible = true
    }
    if (mast) {
      if (off(1)) {
        if (!away.has('pennant')) mast.visible = false
      } else {
        mast.visible = true
        const bend = clamp((stress(1) - 0.12) * 1.25, 0, 1)
        if (bend > 0) {
          side()
          Q.setFromAxisAngle(axis, bend * 1.05)
          mast.quaternion.copy(Q)
        } else mast.quaternion.set(0, 0, 0, 1)
      }
    }
    if (!off(2)) {
      const bend = clamp((stress(2) - 0.12) * 1.2, 0, 1)
      if (bend > 0) {
        const p = split('lidar')
        side()
        if (p) tilt(p.mesh, p.pivot, bend * 0.42)
      } else if (pieces.lidar)
        (pieces.lidar.mesh.quaternion.set(0, 0, 0, 1), pieces.lidar.mesh.position.set(0, 0, 0))
    } else if (!away.has('lidar')) {
      const p = split('lidar')
      if (p) p.mesh.visible = false
    }
    if (lid && off(3)) {
      const from = lid.geometry.userData.badgeStart
      if (from !== undefined) lid.geometry.setDrawRange(0, from)
    }
    if (!off(4)) {
      const bend = clamp((stress(4) - 0.15) * 1.2, 0, 1)
      if (bend > 0) {
        const p = split('bumper')
        axis.set(0, 0, -1)
        if (p) tilt(p.mesh, p.pivot, bend * 0.3)
      } else if (pieces.bumper)
        (pieces.bumper.mesh.quaternion.set(0, 0, 0, 1), pieces.bumper.mesh.position.set(0, 0, 0))
    } else if (!away.has('bumper')) {
      const p = split('bumper')
      if (p) p.mesh.visible = false
    }
  }
  // ---- repair in the garage ----
  let healing = -1
  let then = 0
  function heal() {
    const now = performance.now() / 1000
    healing = Math.min(1, healing + Math.min(0.05, now - then) / 0.6)
    then = now
    // Quick at first, then it settles, a little past straight and back.
    const f = 1 - healing
    for (const s of skins) s.ease(f * f * f * Math.cos(healing * 6))
    if (healing < 1) return
    healing = -1
    marks = whole
    stress = () => 0
    gone = []
    seen = ''
  }
  const whole = marksOf(null)

  const update = model.update
  model.update = (...a) => {
    update(...a)
    if (healing >= 0) heal()
    after()
  }

  return {
    model,
    pieces,
    fit: fitOf(places),
    /**
     * Show these marks. `how(k)` is how close part k of PIECES is to coming
     * off, 1 or more = gone. Costs nothing while nothing changes.
     */
    show(now, how, lost) {
      let key = ''
      for (let k = 0; k < now.many; k++) {
        const o = now.at + k * now.size
        key +=
          Math.round(now.state[o + 6]) +
          ',' +
          Math.round(now.state[o] * 60 + now.state[o + 2] * 7000) +
          ';'
      }
      marks = now
      stress = how
      // The copy that flies is made before the part is hidden.
      for (const s of SPARES) {
        const off = lost.includes(s.name)
        if (off === gone.includes(s.name)) continue
        if (off) piece(s.name)
        strip(s, off)
      }
      gone = lost
      if (key === seen) return false
      seen = key
      for (const s of skins) s.apply(now)
      return true
    },
    lost: name => gone.includes(name),
    /** Damage as plain data, without a race: the garage, a rover online. */
    wear(value) {
      const data = tidy(value)
      const lost = data?.lost ?? []
      const how = k => (lost.includes(PIECES[k]) ? 2 : 0)
      return this.show(marksOf(data), how, lost)
    },
    /** The dents flatten in 0.6 s and everything is back in its place. */
    heal() {
      if (!marks || healing >= 0) return
      stress = () => 0
      for (const s of SPARES) if (gone.includes(s.name)) strip(s, false)
      gone = []
      if (lid) lid.geometry.setDrawRange(0, Infinity)
      for (const p of Object.values(pieces)) p.mesh.visible = true
      healing = 0
      then = performance.now() / 1000
    },
    get healing() {
      return healing >= 0
    },
    /** A flying part gets its place in the world from the yard: returns its mesh. */
    release(name, scene) {
      const p = piece(name)
      if (!p) return null
      if (!away.has(name)) {
        away.add(name)
        scene.add(p.mesh)
        p.mesh.visible = true
        p.mesh.matrixAutoUpdate = false
        if (name === 'pennant') {
          // It stops blinking and swinging: a copy of how it is now would swing on.
          p.still = true
        }
      }
      return p.mesh
    },
    /** Back on the rover, after a seek or a repair. */
    recall(name) {
      const p = pieces[name]
      if (!p || !away.has(name)) return
      away.delete(name)
      p.mesh.matrixAutoUpdate = true
      if (p.home) {
        p.home.add(p.mesh)
        p.mesh.position.set(0, 0, 0)
        if (name === 'pennant') p.mesh.position.copy(foot)
        p.mesh.quaternion.set(0, 0, 0, 1)
      } else p.mesh.removeFromParent()
      if (name === 'plate') lid?.geometry.setDrawRange(0, Infinity)
    },
    away,
    dispose() {
      for (const name of [...away]) {
        const { mesh } = pieces[name]
        mesh.removeFromParent()
        mesh.traverse(m => m.isMesh && m.geometry.dispose())
      }
      away.clear()
    },
  }
}
