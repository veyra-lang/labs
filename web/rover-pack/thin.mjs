// Fewer triangles where nobody can see them. Not one draw call more.
//
// Walls, stands and small things are made of separate pieces: boards, panes,
// bolts. Their list of triangles is sorted once, the big pieces first. Far away
// a mesh draws only the front of its list: what it leaves out is smaller than a
// dot of the screen. The road has a row of triangles every 13 cm. Far away it
// takes every second or fourth row where the road is smooth; the ends of a
// stretch are always the same rows, so no gap opens.

/** Sizes of pieces in metres where the list can end. */
export const SIZES = [1, 0.5, 0.25, 0.125, 0.06, 0.03]

/**
 * Sort the triangles by the size of their piece. Returns the new list and its
 * ends: with ends[k] indices every piece of SIZES[k] or more is drawn.
 */
export function bigFirst(position, index) {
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
  const low = new Float32Array(up.length * 3).fill(Infinity)
  const high = new Float32Array(up.length * 3).fill(-Infinity)
  for (let i = 0; i < index.length; i++) {
    const v = index[i] * 3
    const r = root(index[i]) * 3
    for (let c = 0; c < 3; c++) {
      if (position[v + c] < low[r + c]) low[r + c] = position[v + c]
      if (position[v + c] > high[r + c]) high[r + c] = position[v + c]
    }
  }
  const group = new Uint8Array(index.length / 3)
  const ends = new Uint32Array(SIZES.length)
  for (let i = 0; i < index.length; i += 3) {
    const r = root(index[i]) * 3
    const size = Math.max(high[r] - low[r], high[r + 1] - low[r + 1], high[r + 2] - low[r + 2])
    let k = 0
    while (k < SIZES.length && size < SIZES[k]) k++
    group[i / 3] = k
    if (k < SIZES.length) ends[k] += 3
  }
  for (let k = 1; k < ends.length; k++) ends[k] += ends[k - 1]
  const at = [0, ...ends]
  const sorted = new index.constructor(index.length)
  for (let i = 0; i < index.length; i += 3) {
    const to = at[group[i / 3]]
    at[group[i / 3]] = to + 3
    sorted[to] = index[i]
    sorted[to + 1] = index[i + 1]
    sorted[to + 2] = index[i + 2]
  }
  return { index: sorted, ends }
}

/** How long the list has to be when nothing smaller than `least` can be seen. */
export function endFor(least, ends, all) {
  for (let k = 0; k < SIZES.length; k++) if (SIZES[k] <= least) return ends[k]
  return all
}

/**
 * Rows for a strip of the road from row `a` to row `b`, in steps of at most
 * `step`. A row stays where leaving it out would move the road by more than `slack`.
 */
export function rows(position, across, a, b, step, slack) {
  const out = [a]
  const cols = [0, 1, across >> 2, across >> 1, across - (across >> 2), across - 1, across]
  const fits = (from, to) => {
    for (let r = from + 1; r < to; r++) {
      const t = (r - from) / (to - from)
      for (const c of cols) {
        let d = 0
        for (let k = 0; k < 3; k++) {
          const p = position[(from * (across + 1) + c) * 3 + k]
          const q = position[(to * (across + 1) + c) * 3 + k]
          d += (position[(r * (across + 1) + c) * 3 + k] - p - (q - p) * t) ** 2
        }
        if (d > slack * slack) return false
      }
    }
    return true
  }
  for (let r = a; r < b;) {
    let s = Math.min(step, b - r)
    while (s > 1 && !fits(r, r + s)) s--
    out.push((r += s))
  }
  return out
}

/** How many squares lie across a grid of triangles, or 0 when it is something else. */
export function acrossOf(index) {
  if (index.length < 6) return 0
  const first = [...index.subarray(0, 6)]
  const across = Math.max(...first) - 2
  if (Math.min(...first) !== 0 || across < 2 || index.length % (across * 6)) return 0
  // Every square of the grid has to look like the first one.
  for (const q of [1, across - 1, across, index.length / 6 - 1]) {
    const base = Math.floor(q / across) * (across + 1) + (q % across)
    for (let k = 0; k < 6; k++) if (index[q * 6 + k] !== first[k] + base) return 0
  }
  return across
}

/** The triangles between the given rows, in the pattern of the grid. */
export function strip(index, across, list) {
  const out = []
  for (let k = 0; k + 1 < list.length; k++)
    for (let c = 0; c < across; c++)
      for (let i = 0; i < 6; i++) {
        const far = index[i] > across
        const row = far ? list[k + 1] : list[k]
        out.push(row * (across + 1) + (far ? index[i] - across - 1 : index[i]) + c)
      }
  return out
}

//             phone  laptop  best
const DOT = [0.9, 0.8, 0.6] // pieces smaller than this part of a dot are left out
const SHADE = [0.06, 0.03, 0.03] // metres: smaller pieces throw no shadow
const HALF = [9, 13, 20] // metres: from here on every second row of the road
const QUARTER = [22, 32, 50]
const STRETCH = [Infinity, 45, 40] // metres of a bank in one mesh; a phone takes no more calls
const CROWD = [14, 20, 30] // metres to the nearest of a group
const TILE = [Infinity, 80, 64] // metres of land in one mesh

export function thin(T) {
  let things = [] // { box, range, ends, all, shade, mesh }
  let roads = [] // { box, range, sets: [start, count] x 3, mesh }
  let crowds = [] // groups of people with a simple shape for far away
  let level = 0

  function pieces(mesh) {
    const g = mesh.geometry
    const { index, ends } = bigFirst(g.attributes.position.array, g.index.array)
    const all = index.length
    // Nothing small in it: leave it alone.
    if (ends.at(-3) > 0.93 * all) return
    g.setIndex(new T.Attribute(index, 1))
    if (!g.boundingBox) g.computeBoundingBox()
    const one = { mesh, box: g.boundingBox, range: g.drawRange, ends, all, now: all }
    const shade = endFor(SHADE[level], ends, all)
    if (mesh.castShadow) {
      mesh.onBeforeShadow = () => (one.range.count = shade)
      mesh.onAfterShadow = () => (one.range.count = one.now)
    }
    things.push(one)
  }

  /** Stretches of a road or a bank. All of them share one list of triangles. */
  function road(meshes) {
    const old = meshes[0]?.geometry.index
    if (!old || meshes.some(m => m.geometry.index !== old)) return
    const across = acrossOf(old.array)
    if (!across) return
    const position = meshes[0].geometry.attributes.position.array
    const more = []
    const found = []
    for (const mesh of meshes) {
      const { start, count } = mesh.geometry.drawRange
      const a = start / (across * 6)
      const b = a + count / (across * 6)
      if (a % 1 || b % 1 || !mesh.geometry.boundingBox) return
      const sets = [start, count]
      for (const [step, slack] of [
        [2, 0.01],
        [4, 0.025],
      ]) {
        const list = strip(old.array, across, rows(position, across, a, b, step, slack))
        sets.push(old.array.length + more.length, list.length)
        for (const i of list) more.push(i)
      }
      found.push({ mesh, box: mesh.geometry.boundingBox, range: mesh.geometry.drawRange, sets })
    }
    const index = new old.array.constructor(old.array.length + more.length)
    index.set(old.array)
    index.set(more, old.array.length)
    const all = new T.Attribute(index, 1)
    for (const mesh of meshes) mesh.geometry.setIndex(all)
    roads.push(...found)
  }

  /**
   * Cut a mesh into ranges [start, count] of its list, so that what is behind the
   * camera is not drawn. The other parts hang on the first one: who hides it hides all.
   */
  function cut(mesh, ranges) {
    const g = mesh.geometry
    const index = g.index.array
    const position = g.attributes.position.array
    return ranges.map(([start, count], k) => {
      let part = g
      if (k) {
        part = new T.Geometry()
        part.setIndex(g.index)
        for (const [name, a] of Object.entries(g.attributes)) part.setAttribute(name, a)
      }
      const [min, max] = [new T.V3(9e9, 9e9, 9e9), new T.V3(-9e9, -9e9, -9e9)]
      const p = new T.V3()
      for (let i = start; i < start + count; i++) {
        p.fromArray(position, index[i] * 3)
        min.min(p)
        max.max(p)
      }
      const sphere = (g.boundingSphere ?? (g.computeBoundingSphere(), g.boundingSphere)).clone()
      sphere.center.addVectors(min, max).multiplyScalar(0.5)
      sphere.radius = min.distanceTo(max) / 2
      part.setDrawRange(start, count)
      part.boundingBox = { min, max }
      part.boundingSphere = sphere
      if (!k) return mesh
      const one = new T.Mesh(part, mesh.material)
      one.name = mesh.name
      one.receiveShadow = mesh.receiveShadow
      one.renderOrder = mesh.renderOrder
      one.matrixAutoUpdate = false
      mesh.add(one)
      return one
    })
  }

  /** The strip of land beside the road. */
  function bank(mesh) {
    const across = acrossOf(mesh.geometry.index.array)
    if (!across) return
    const position = mesh.geometry.attributes.position.array
    const { index } = mesh.geometry
    const many = index.array.length / (across * 6)
    if (STRETCH[level] === Infinity) {
      // One mesh with fewer rows, the same for near and far.
      const list = strip(index.array, across, rows(position, across, 0, many, 3, 0.005))
      mesh.geometry.setIndex(new T.Attribute(index.array.constructor.from(list), 1))
      return
    }
    let long = 0
    for (let r = 0; r < many; r++) {
      const at = (r * (across + 1) + (across >> 1)) * 3
      const to = at + (across + 1) * 3
      long += Math.hypot(position[to] - position[at], position[to + 2] - position[at + 2])
    }
    const parts = Math.max(1, Math.round(long / STRETCH[level]))
    const from = Array.from({ length: parts + 1 }, (_, k) => Math.round((k * many) / parts))
    road(
      cut(
        mesh,
        from.slice(1).map((b, k) => [from[k] * across * 6, (b - from[k]) * across * 6]),
      ),
    )
  }

  /** The land under the circuit, in square tiles. */
  function land(mesh) {
    const g = mesh.geometry
    const index = g.index.array
    const position = g.attributes.position.array
    const tiles = new Map()
    for (let i = 0; i < index.length; i += 3) {
      const at = index[i] * 3
      const key =
        Math.floor(position[at] / TILE[level]) + ' ' + Math.floor(position[at + 2] / TILE[level])
      if (!tiles.has(key)) tiles.set(key, [])
      tiles.get(key).push(index[i], index[i + 1], index[i + 2])
    }
    const sorted = new index.constructor(index.length)
    const ranges = []
    let end = 0
    for (const tile of tiles.values()) {
      sorted.set(tile, end)
      ranges.push([end, tile.length])
      end += tile.length
    }
    g.setIndex(new T.Attribute(sorted, 1))
    cut(mesh, ranges)
  }

  function away({ min, max }, p) {
    const x = Math.max(min.x - p.x, 0, p.x - max.x)
    const y = Math.max(min.y - p.y, 0, p.y - max.y)
    const z = Math.max(min.z - p.z, 0, p.z - max.z)
    return Math.sqrt(x * x + y * y + z * z)
  }

  return {
    /** Once for each circuit, before its first picture. */
    take(root, quality) {
      this.clear()
      level = quality
      const all = []
      root.traverse(mesh => mesh.isMesh && mesh.geometry.index && all.push(mesh))
      road(all.filter(mesh => mesh.name === 'Rally course'))
      for (const mesh of all)
        if (/^Rally (structure|detail|cable|scatter)/.test(mesh.name)) pieces(mesh)
        else if (mesh.name === 'Bank') bank(mesh)
        else if (mesh.name === 'Island terrain' && TILE[level] < Infinity) land(mesh)
        else if (mesh.userData.low) crowds.push(mesh)
    },
    /** For each picture: `high` is the height of the picture in dots. */
    step(camera, high) {
      const at = camera.position
      // The size in metres, one metre away, of what is too small to see.
      const least = (DOT[level] * 2) / (camera.projectionMatrix.elements[5] * high)
      for (let i = 0; i < things.length; i++) {
        const one = things[i]
        if (!one.mesh.visible) continue
        one.now = endFor(away(one.box, at) * least, one.ends, one.all)
        one.range.count = one.now
      }
      for (let i = 0; i < crowds.length; i++) {
        const { boundingSphere: ball, userData } = crowds[i]
        const far = ball.center.distanceTo(at) - ball.radius > CROWD[level]
        crowds[i].geometry = far ? userData.low : userData.fine
      }
      for (let i = 0; i < roads.length; i++) {
        const { box, range, sets } = roads[i]
        const d = away(box, at)
        const k = d < HALF[level] ? 0 : d < QUARTER[level] ? 2 : 4
        range.start = sets[k]
        range.count = sets[k + 1]
      }
    },
    clear() {
      for (const mesh of crowds) mesh.geometry = mesh.userData.fine
      things = []
      roads = []
      crowds = []
    },
    get size() {
      return { things: things.length, roads: roads.length, crowds: crowds.length }
    },
  }
}
