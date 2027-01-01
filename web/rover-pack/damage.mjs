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
    half: [0.166, 0.039, 0.014],
    mass: 0.8,
    of: 'plastic',
    hop: 0.35,
    at: [0, 0.2215, 0.385],
  },
]
// Parts from the garage. `take` finds their models by name, see parts/kit.mjs.
const pipes = { type: 'box', half: [0.035, 0.12, 0.035], mass: 0.8, of: 'metal', hop: 0.3 }
const sidePipes = new Set(['v8', 'v6', 'v10', 'v12'])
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
    has: b => sidePipes.has(b.engine),
    take: /^exhaust-left$/,
    breaks: 5.4,
    where: 'left',
    at: [-0.25, 0.4, 0.2],
    ...pipes,
  },
  {
    name: 'engine-right',
    has: b => sidePipes.has(b.engine) || b.engine === 'diesel',
    take: /^(exhaust|stack)-right$/,
    breaks: 5.4,
    where: 'right',
    at: [0.25, 0.4, 0.2],
    ...pipes,
  },
]
// The lidar of the garage, see parts/scope.mjs. It is lost like the one of the body.
const CROWN = { name: 'lidar', part: 'scope', take: /^scope$/ }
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
const ROLL = new Float64Array(4096)
for (let i = 0, a = 7; i < 4096; i++) {
  a = Math.imul(a ^ (a >>> 15), 2246822519) + 40503
  ROLL[i] = ((a ^ (a >>> 13)) >>> 0) / 4294967296 - 0.5
}
/** Straight between the points of the grid: that gives folds with sharp edges. */
function noise(x, y, z) {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const k = Math.floor(z)
  const a = x - i
  const b = y - j
  const c = z - k
  const at = i * 73 + j * 719 + k * 1291
  const row = o => ROLL[o & 4095] * (1 - a) + ROLL[(o + 73) & 4095] * a
  return (
    (row(at) * (1 - b) + row(at + 719) * b) * (1 - c) +
    (row(at + 1291) * (1 - b) + row(at + 2010) * b) * c
  )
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

/**
 * The geometry with free room at its end for `more` triangles. Order of the
 * triangles: hull, new ones, number plate, then the empty rest.
 */
function roomy(T, geometry, more) {
  const { attributes, userData } = geometry
  const n = attributes.position.count
  const big = n + Math.ceil(more * 0.85)
  const g = new T.Geometry()
  for (const [name, a] of Object.entries(attributes)) {
    const array = new Float32Array(big * a.itemSize)
    for (let i = 0; i < n; i++)
      for (let c = 0; c < a.itemSize; c++) array[i * a.itemSize + c] = a.getComponent(i, c)
    g.setAttribute(name, new T.Attribute(array, a.itemSize))
  }
  g.setAttribute('hurt', new T.Attribute(new Float32Array(big * 4), 4))
  const old = geometry.index.array
  const index =
    big < 65535 ? new Uint16Array(old.length + more * 3) : new Uint32Array(old.length + more * 3)
  index.set(old)
  g.setIndex(new T.Attribute(index, 1))
  Object.assign(g.userData, userData)
  g.boundingSphere = geometry.boundingSphere?.clone() ?? null
  g.setDrawRange(0, old.length)
  // Which piece of the hull a triangle belongs to, and the box of every piece.
  const boxes = islands(g, old.length)
  const piece = new Uint16Array(index.length / 3)
  const box = { min: [9, 9, 9], max: [-9, -9, -9] }
  boxes.forEach((b, k) => {
    for (const i of b.faces) piece[i / 3] = k
    for (let c = 0; c < 3; c++) {
      box.min[c] = Math.min(box.min[c], b.min[c])
      box.max[c] = Math.max(box.max[c], b.max[c])
    }
  })
  // Plates, lamps and bumpers on the hull give way a little less than the sheet
  // under them, so that it never shows through.
  const proud = new Uint8Array(big).fill(1)
  const wide = box.max[0] - box.min[0]
  const tall = box.max[1] - box.min[1]
  for (const b of boxes)
    if (b.max[0] - b.min[0] > wide * 0.8 && b.max[1] - b.min[1] > Math.min(0.2, tall * 0.4))
      for (const i of b.faces) proud[old[i]] = proud[old[i + 1]] = proud[old[i + 2]] = 0
  return {
    g,
    points: n,
    corners: old.length,
    most: big,
    sent: n,
    cut: false,
    share: more,
    boxes,
    piece,
    box,
    proud,
  }
}

/**
 * Cut triangles around a dent until no edge is longer than `h.fine`. An edge
 * is cut or not by its own ends alone, so both its triangles agree and no gap
 * opens. A dent takes at most half of the room that is left.
 */
function refine(room, h) {
  // Too many triangles: cut less finely and nearer to the middle.
  for (let f = 1; f < 14; f *= 1.35) if (cutAt(room, h, h.fine * f, f ** -0.6)) return
}
function cutAt(room, h, fine, near) {
  const { g, base, normal } = room
  const index = g.index.array
  const list = Object.values(g.attributes)
  const p = g.attributes.position.array
  const from = room.points
  // Many small dents need as much as a few big ones: nobody takes all.
  const free = Math.min((index.length - room.corners) / 6, room.share * (0.09 + 0.16 * h.t))
  const lines = new Map()
  const none = []
  /** The new points between a and b, in order. */
  function between(a, b) {
    const key = a < b ? a * 1048576 + b : b * 1048576 + a
    let line = lines.get(key)
    if (!line) {
      line = none
      const x = base[a * 3] - base[b * 3]
      const y = base[a * 3 + 1] - base[b * 3 + 1]
      const z = base[a * 3 + 2] - base[b * 3 + 2]
      const r = Math.sqrt(x * x + y * y + z * z) / 2
      if (
        r * 2 > fine &&
        Math.abs((base[a * 3] + base[b * 3]) / 2 - h.x) < h.wx * near + r &&
        Math.abs((base[a * 3 + 1] + base[b * 3 + 1]) / 2 - h.y) < h.wy * near + r &&
        Math.abs((base[a * 3 + 2] + base[b * 3 + 2]) / 2 - h.z) < h.wz * near + r &&
        room.points < room.most
      ) {
        const low = Math.min(a, b)
        const high = Math.max(a, b)
        const m = room.points++
        room.proud[m] = room.proud[a] & room.proud[b]
        for (const { array, itemSize } of list)
          for (let c = 0; c < itemSize; c++)
            array[m * itemSize + c] = (array[a * itemSize + c] + array[b * itemSize + c]) / 2
        for (let c = 0; c < 3; c++) {
          base[m * 3 + c] = p[m * 3 + c] = (base[a * 3 + c] + base[b * 3 + c]) / 2
          normal[m * 3 + c] = (normal[a * 3 + c] + normal[b * 3 + c]) / 2
        }
        line = [...between(low, m), m, ...between(m, high)]
        line.middle = m
      }
      lines.set(key, line)
    }
    if (a < b || !line.length) return line
    const back = line.slice().reverse()
    back.middle = line.middle
    return back
  }
  const out = []
  const owner = []
  function fill(a, b, c) {
    const ab = between(a, b)
    const bc = between(b, c)
    const ca = between(c, a)
    const many = (ab.length > 0) + (bc.length > 0) + (ca.length > 0)
    if (many === 3) {
      const x = ab.middle
      const y = bc.middle
      const z = ca.middle
      fill(a, x, z)
      fill(x, b, y)
      fill(z, y, c)
      fill(x, y, z)
    } else if (!many) out.push(a, b, c)
    else if (!bc.length) strip(a, ab, b, c, ca)
    else if (!ca.length) strip(b, bc, c, a, ab)
    else strip(c, ca, a, b, bc)
  }
  /** A sliver from its tip a: `up` lies between a and b, `down` between c and a. */
  function strip(a, up, b, c, down) {
    const P = [a, ...up, b]
    const Q = [a, ...down.slice().reverse(), c]
    out.push(a, P[1], Q[1])
    let i = 1
    let j = 1
    while (i < P.length - 1 || j < Q.length - 1)
      if (j === Q.length - 1 || (i < P.length - 1 && i * (Q.length - 1) <= j * (P.length - 1)))
        out.push(P[i], P[++i], Q[j])
      else out.push(P[i], Q[j + 1], Q[j++])
  }
  const end = g.userData.badgeStart ?? room.corners
  // Only pieces at the side that was hit: hull, plates on it, lamps. Not what is behind them.
  const flat = [h.nx, h.ny, h.nz]
  const top = Math.max(...flat.map(Math.abs)) * 0.7
  const outer = room.boxes.map(b =>
    flat.some(
      (v, c) =>
        Math.abs(v) >= top &&
        (v < 0 ? b.max[c] > room.box.max[c] - 0.05 : b.min[c] < room.box.min[c] + 0.05),
    ),
  )
  const { piece } = room
  const places = []
  for (let i = 0; i < end; i += 3) {
    if (!outer[piece[i / 3]]) continue
    const a = index[i]
    const b = index[i + 1]
    const c = index[i + 2]
    if (a === b) continue
    if (!between(a, b).length && !between(b, c).length && !between(c, a).length) continue
    places.push(i)
    fill(a, b, c)
    while (owner.length < out.length / 3) owner.push(piece[i / 3])
    if (out.length / 3 - places.length > free || room.points >= room.most) {
      room.points = from
      return false
    }
  }
  const more = out.length / 3 - places.length
  if (!more) return true
  // The number plate stays the end of the list.
  index.copyWithin(end + more * 3, end, room.corners)
  piece.copyWithin(end / 3 + more, end / 3, room.corners / 3)
  for (let k = 0; k < out.length; k += 3) {
    const at = k / 3 < places.length ? places[k / 3] : end + k - places.length * 3
    piece[at / 3] = owner[k / 3]
    index[at] = out[k]
    index[at + 1] = out[k + 1]
    index[at + 2] = out[k + 2]
  }
  room.corners += more * 3
  if (g.userData.badgeStart !== undefined) g.userData.badgeStart += more * 3
  // A plate that is gone stays hidden.
  const bare = g.drawRange.count <= end
  g.setDrawRange(0, bare ? end + more * 3 : room.corners)
  g.userData.all = room.corners
  room.cut = true
  return true
}

/** Separate pieces of a mesh: which triangles hang together, and their box. */
function islands(geometry, end = geometry.index.array.length) {
  const index = geometry.index.array
  const p = geometry.attributes.position.array
  const up = new Int32Array(p.length / 3).map((_, i) => i)
  const root = i => {
    while (up[i] !== i) i = up[i] = up[up[i]]
    return i
  }
  for (let i = 0; i < end; i += 3) {
    if (index[i] === index[i + 1]) continue
    const a = root(index[i])
    up[root(index[i + 1])] = a
    up[root(index[i + 2])] = a
  }
  const found = new Map()
  for (let i = 0; i < end; i += 3) {
    if (index[i] === index[i + 1]) continue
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
function shell(T, mesh, fine, more) {
  let base = null
  let normal = null
  let room = null
  // Another build gave the lid another shape: start again from that one.
  const fresh = () => {
    if (base && mesh.geometry !== room.g) {
      base = bent = null
      known = new Map()
    }
  }
  function prepare() {
    const old = mesh.geometry
    room = roomy(T, old, more)
    const { position, normal: turned } = room.g.attributes
    room.base = base = Float32Array.from(position.array)
    room.normal = normal = Float32Array.from(turned.array)
    mesh.geometry = room.g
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
      const flat = lx * lx + ly * ly + lz * lz
      if (h.crush) {
        // A hard blow pushes the whole end in, most where it hit, least far behind.
        const f = (1 - flat / 0.17) * (1 - Math.abs(along) / 0.26)
        if (flat < 0.17 && f > 0) {
          const deep = h.crush * f * (1 + 0.35 * noise(x * 5, y * 5 + 11, z * 5))
          D[0] += h.nx * deep
          D[1] += h.ny * deep
          D[2] += h.nz * deep
        }
      }
      const q = (flat + along * along * 0.3) / (h.wide * h.wide)
      if (q > 1) continue
      // Sheet metal folds: a rim with corners, a flat floor, creases across it.
      const n1 = noise(x * 9 + 7, y * 9, z * 9)
      const r = Math.sqrt(q) * (1 + n1 * 0.7)
      const f = clamp((1 - r) * 1.7)
      if (!f) continue
      const fold = 1 - Math.min(1, Math.abs(noise(x * 14, y * 14 + 3, z * 14)) * 6)
      const deep = h.deep * (f * 0.95 + (1 - q) * 0.2 - Math.min(f, 0.6) * h.t * fold * 0.75)
      D[0] += h.nx * deep
      D[1] += h.ny * deep
      D[2] += h.nz * deep
      out.dent = Math.max(out.dent, f * (0.35 + 0.65 * h.t))
      out.crease = Math.max(out.crease, f * h.t * clamp(fold))
    }
    const l = Math.hypot(D[0], D[1], D[2])
    if (l > 0.105) for (let c = 0; c < 3; c++) D[c] *= 0.105 / l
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
    const crush = kind ? 0 : 0.07 * clamp((t - 0.35) * 1.6) * Math.min(1, Math.abs(nz / l) * 1.2)
    const hit = land({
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
      crush,
      far: kind ? 0.38 : Math.max(wide * 1.9, crush ? 0.45 : 0),
      // Where and how finely the skin is cut for it.
      wx: kind ? 0.11 : wide * 1.25,
      wy: kind ? wide : wide * 1.25,
      wz: kind ? 0.13 + 0.25 * show : wide * 1.25,
      fine: kind ? Math.max(0.07, fine * 1.8) : Math.max(fine, wide * 0.28),
    })
    return hit
  }
  let bent = null
  let known = new Map()
  const hits = []
  const zones = []
  return {
    mesh,
    /** 1 = as damaged, 0 = whole. For the repair in the garage. */
    ease(f) {
      fresh()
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
    /** Has it a new shape that has not got its dents yet? */
    get stale() {
      return !!base && mesh.geometry !== room.g
    },
    apply(marks) {
      fresh()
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
      for (const hit of zones) refine(room, hit)
      for (const [key, hit] of before) if (hit && !known.has(key)) zones.push(hit)
      if (!zones.length) return
      const g = mesh.geometry
      const p = g.attributes.position.array
      const q = g.attributes.normal.array
      const m = g.attributes.hurt.array
      const e = 0.004
      const end = room.points * 3
      // Only blocks of points that moved go to the graphics card.
      const blocks = []
      for (let i = 0, k = 0; i < end; i += 3, k += 4) {
        const x = base[i]
        const y = base[i + 1]
        const z = base[i + 2]
        let near = false
        for (let c = 0; c < zones.length && !near; c++) {
          const h = zones[c]
          near = Math.abs(x - h.x) < h.far && Math.abs(y - h.y) < h.far && Math.abs(z - h.z) < h.far
        }
        if (!near) continue
        const block = Math.floor(i / 768)
        if (blocks.at(-1) !== block) blocks.push(block)
        push(hits, x, y, z)
        const less = room.proud[i / 3] ? 0.84 : 1
        const dx = D[0] * less
        const dy = D[1] * less
        const dz = D[2] * less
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
          // Turn the normal by the slope of the dent, felt along two directions of the skin.
          const dot = (dx * nx + dy * ny + dz * nz) / less
          const ax = nx
          const ay = ny
          const az = nz
          const flat = Math.abs(ay) < 0.8
          // u = up x n or x x n, v = n x u
          let ux = flat ? az : 0
          let uy = flat ? 0 : -az
          let uz = flat ? -ax : ay
          const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1
          ux /= ul
          uy /= ul
          uz /= ul
          const vx = ay * uz - az * uy
          const vy = az * ux - ax * uz
          const vz = ax * uy - ay * ux
          push(hits, x + ux * e, y + uy * e, z + uz * e)
          const gu = (D[0] * ax + D[1] * ay + D[2] * az - dot) / e
          push(hits, x + vx * e, y + vy * e, z + vz * e)
          const gv = (D[0] * ax + D[1] * ay + D[2] * az - dot) / e
          nx -= gu * ux + gv * vx
          ny -= gu * uy + gv * vy
          nz -= gu * uz + gv * vz
          const l = Math.hypot(nx, ny, nz) || 1
          nx /= l
          ny /= l
          nz /= l
        }
        q[i] = nx
        q[i + 1] = ny
        q[i + 2] = nz
      }
      for (const name in g.attributes) {
        const a = g.attributes[name]
        const moved = name === 'position' || name === 'normal' || name === 'hurt'
        if (!moved && !room.cut) continue
        a.clearUpdateRanges()
        if (moved) {
          // A phone's low-detail lid can be smaller than one block. WebGL
          // rejects the entire upload if the last range extends past the array.
          for (const b of blocks) {
            const first = b * 256
            a.addUpdateRange(first * a.itemSize, Math.min(256, room.points - first) * a.itemSize)
          }
        } else a.addUpdateRange(room.sent * a.itemSize, (room.points - room.sent) * a.itemSize)
        a.needsUpdate = true
      }
      if (room.cut) {
        g.index.needsUpdate = true
        room.cut = false
        room.sent = room.points
      }
    },
  }
}

/** How far a part leans that is nearly off, 0..1. The first hard hit already shows. */
const loose = s => (s > 0.05 ? Math.sqrt(clamp((s - 0.05) * 1.05)) : 0)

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
  const fine = quality < 1 ? (hero ? 0.045 : 0.07) : hero ? 0.026 : 0.04
  const more = (hero ? [2600, 8000, 14000] : [900, 2400, 5000])[
    quality < 1 ? 0 : quality < 2 ? 1 : 2
  ]
  const skins = [body, lid]
    .filter(Boolean)
    .map(m => shell(T, m, fine, m === lid ? more * 0.3 : more * 0.7))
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
    // Under a lidar from the garage the sensor of the body has another key.
    const key = name === 'lidar' && crowned() ? 'puck' : name
    if (pieces[key]) return pieces[key]
    if (!body) return null
    const g = body.geometry
    let inside
    if (name === 'lidar') {
      const m = places.mast
      if (!m?.r) return null
      // Everything that stands on the foot of the mast, a head wider than the foot as well.
      const r = m.r + 0.016
      inside = b =>
        b.min[1] > m.y - 0.05 &&
        Math.abs(b.min[0] + b.max[0]) / 2 < r &&
        Math.abs((b.min[2] + b.max[2]) / 2 - m.z) < r &&
        Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]) < 0.5
    } else if (name === 'bumper') {
      if (places.id !== 'courier') return null
      inside = b => b.min[2] > 0.366 && b.min[1] > 0.155 && b.max[1] < 0.268
    } else return null
    const index = g.index.array
    const faces = islands(g)
      .filter(inside)
      .flatMap(b => b.faces)
    if (!faces.length) return null
    // From now on the shadow takes this mesh and not its rougher copy (coarse.mjs).
    g.userData.open = true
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
    return (pieces[key] = { mesh, home: body.parent, pivot })
  }
  /** The number plate is the end of the triangles of the lid. */
  function plate() {
    const old = pieces.plate
    // Another build has another lid, and its plate elsewhere.
    if (old && (away.has('plate') || old.of === lid.geometry)) return old
    old?.mesh.geometry.dispose()
    const from = lid?.geometry.userData.badgeStart
    if (from === undefined) return null
    const g = lid.geometry
    const mesh = new T.Mesh(g.clone(), lid.material)
    mesh.geometry.setDrawRange(from, Infinity)
    mesh.geometry.boundingSphere = null
    mesh.name = 'Loose plate'
    mesh.castShadow = mesh.receiveShadow = true
    return (pieces.plate = { mesh, home: null, of: lid.geometry })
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
  /** A lidar from the garage stands around the sensor of the body: it flies instead. */
  const crowned = () => !!model.kit?.parts?.some(p => p.name === CROWN.part)
  function crown() {
    const level = model.kit.build?.lidar
    if (pieces.lidar?.of === level || away.has('lidar')) return pieces.lidar
    const p = spare(CROWN)
    if (p) p.of = level
    return p
  }
  function piece(name) {
    if (name === 'plate') return plate()
    if (name === 'lidar' && crowned()) return crown()
    if (pieces[name]) return pieces[name]
    if (name === 'pennant') return pennant()
    const own = SPARES.find(s => s.name === name)
    return own ? spare(own) : split(name)
  }

  /** Which way the strongest blows went: bent parts lean there. */
  /** Loose parts lean towards the blow: the rover stopped, they went on. */
  function side() {
    lean.set(0, 0, 0)
    if (marks)
      for (let k = 0; k < marks.many; k++) {
        const o = marks.at + k * marks.size
        const w = marks.state[o + 6] * (marks.state[o + 7] ? 0.2 : 1)
        lean.x -= marks.state[o + 3] * w
        lean.z -= marks.state[o + 5] * w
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
    // With an engine through it there is less room for that.
    const room = model.kit?.play == null ? 1 : Math.min(1, model.kit.play / 0.14)
    const ajar = stress(0) < 1 ? loose(stress(0)) * room : 0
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
        const bend = loose(stress(1))
        if (bend > 0) {
          side()
          Q.setFromAxisAngle(axis, bend * 1.05)
          mast.quaternion.copy(Q)
        } else mast.quaternion.set(0, 0, 0, 1)
      }
    }
    if (crowned()) {
      const p = off(2) ? split('lidar') : pieces.puck
      if (p) p.mesh.visible = !off(2)
    } else if (!off(2)) {
      const bend = loose(stress(2))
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
  let still = 0 // how much a loose part still leans
  function heal() {
    const now = performance.now() / 1000
    healing = Math.min(1, healing + Math.min(0.05, now - then) / 0.6)
    then = now
    // Quick at first, then it settles, a little past straight and back.
    const f = 1 - healing
    for (const s of skins) s.ease(f * f * f * Math.cos(healing * 6))
    still = f * f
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
      for (const s of crowned() ? [...SPARES, CROWN] : SPARES) {
        const off = lost.includes(s.name)
        if (off === gone.includes(s.name)) continue
        if (off) piece(s.name)
        strip(s, off)
      }
      gone = lost
      if (key === seen && !skins.some(s => s.stale)) return false
      seen = key
      for (const s of skins) s.apply(now)
      return true
    },
    lost: name => gone.includes(name),
    /** Damage as plain data, without a race: the garage, a rover online. */
    wear(value) {
      const data = tidy(value)
      const lost = data?.lost ?? []
      const how = k => (lost.includes(PIECES[k]) ? 2 : (data?.loose?.[k] ?? 0) / 100)
      return this.show(marksOf(data), how, lost)
    },
    /** The dents flatten in 0.6 s and everything is back in its place. */
    heal() {
      if (!marks || healing >= 0) return
      const was = stress
      stress = k => (was(k) < 1 ? was(k) * still : 0)
      still = 1
      for (const s of [...SPARES, CROWN]) if (gone.includes(s.name)) strip(s, false)
      gone = []
      if (lid) lid.geometry.setDrawRange(0, lid.geometry.userData.all ?? Infinity)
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
        p.mesh.userData.loose = true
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
      if (name === 'plate') lid?.geometry.setDrawRange(0, lid.geometry.userData.all ?? Infinity)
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
