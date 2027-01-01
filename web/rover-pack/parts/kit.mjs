// The kit of one rover: builds the models of a build into one mesh (and one
// more for what sits on the lid), moves it, and takes single parts off.
import { COURIER, places } from './mounts.mjs'
import { GUARD_UV } from './belt-shield.mjs'
import { SLIDE } from './shade.mjs'
import { turbines } from './turbo.mjs'
import { engines } from './engines.mjs'
import { intakes, tanks } from './air3d.mjs'
import { bodykit, frames, wings } from './bodywork.mjs'
import { lamps, noses } from './front.mjs'
import { scope } from './scope.mjs'
import { leg } from './legs.mjs'
import { wheel } from './tires.mjs'
import { LIME } from './metal.mjs'
import { Forge, stuff } from './forge.mjs'
import { plan } from './plan.mjs'
import { above, absorb, cradle, cut, lips, pierce, play } from './cradle.mjs'

const clip = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const ease = (dt, rate) => 1 - Math.exp(-dt * rate)

/** The models of a build, without any browser code. */
export function models(build, detail, mounts = COURIER, accent = null) {
  const p = places(mounts)
  const body = new Forge(detail, p)
  const lid = new Forge(detail, p)
  // What stands above the lid, on a frame in the box: engines, tanks, wings, a cage.
  const deck = new Forge(detail, above(p))
  body.plan = lid.plan = deck.plan = plan(build, p)
  if (build.turbine) turbines(body, build.turbine)
  const paint = accent ? stuff(accent, 0.36, 0.05) : LIME
  engines(body, lid, deck, build)
  tanks(body, deck, build)
  intakes(body, lid, deck, build)
  wings(body, lid, deck, build, paint)
  bodykit(body, build, paint)
  frames(body, lid, deck, build)
  noses(body, build, paint)
  lamps(body, build)
  scope(body, lid, build, paint)
  cradle(body, build)
  pierce(lid, ['ribs', 'rails'])
  lips(lid)
  const loose = play(deck, p, body.plan.holes)
  absorb(body, deck)
  for (const f of [body, lid]) for (const hole of [...f.nozzles, ...f.pipes]) hole.lid = f === lid
  return {
    body,
    lid,
    holes: body.plan.holes,
    play: loose,
    plate: body.plan.plate,
    nozzles: [...body.nozzles, ...lid.nozzles],
    pipes: [...body.pipes, ...lid.pipes],
  }
}

// The last few builds, ready for a graphics card. Rivals of one kind share them.
const shelf = new Map()
function pack(forge) {
  return {
    position: new Float32Array(forge.p),
    normal: new Float32Array(forge.n),
    color: new Float32Array(forge.c),
    finish: new Float32Array(forge.f),
    uv: new Float32Array(forge.uv),
    index: forge.count > 65535 ? new Uint32Array(forge.i) : new Uint16Array(forge.i),
    parts: forge.parts,
  }
}

/** One wheel, or one leg, for the instances of the game. `add`: the rim of another kind. */
export function running(what, detail, build, mounts = COURIER, accent = null, add = null) {
  const size = `${mounts.id}.${build.wheels ?? 0}.${build.springs ?? 0}`
  const key = [what, detail, size, accent, build.tire, build.gears].join()
  let made = shelf.get(key)
  if (made) shelf.delete(key)
  else {
    if (what === 'leg') made = pack(leg(detail, build, mounts))
    else {
      const f = wheel(detail, build, {
        rim: !add,
        accent: accent ? stuff(accent, 0.36, 0.05) : null,
      })
      const [r, w] = [mounts.wheel.r / 0.103, mounts.wheel.w / 0.037]
      for (let k = 0; k < f.p.length; k++) f.p[k] *= k % 3 === 1 ? w : r
      made = pack(f)
      if (add) made = join(made, add)
    }
  }
  shelf.set(key, made)
  if (shelf.size > 24) shelf.delete(shelf.keys().next().value)
  return made
}
/** Adds the points of a finished geometry with the same attributes. */
function join(a, g) {
  const out = {}
  const n = a.position.length / 3
  for (const key of Object.keys(SIZE)) {
    const b = g.attributes[key].array
    out[key] = new Float32Array(a[key].length + b.length)
    out[key].set(a[key])
    out[key].set(b, a[key].length)
  }
  const index = [...a.index, ...Array.from(g.index.array, i => i + n)]
  return { ...a, ...out, index: new Uint16Array(index) }
}
const SIZE = { position: 3, normal: 3, color: 3, finish: 4, uv: 2 }
export function shape(build, detail, mounts = COURIER, accent = null) {
  const key = detail + mounts.id + accent + JSON.stringify(build)
  let made = shelf.get(key)
  if (made) shelf.delete(key)
  else {
    const m = models(build, detail, mounts, accent)
    made = {
      body: pack(m.body),
      lid: pack(m.lid),
      nozzles: m.nozzles,
      pipes: m.pipes,
      holes: m.holes,
      play: m.play,
      plate: m.plate,
    }
  }
  shelf.set(key, made)
  if (shelf.size > 24) shelf.delete(shelf.keys().next().value)
  return made
}

/** Two shapes in one, the second for the shadow. */
function twin(a, b) {
  const out = { ...a }
  for (const key of Object.keys(SIZE)) {
    out[key] = new Float32Array(a[key].length + b[key].length)
    out[key].set(a[key])
    out[key].set(b[key], a[key].length)
  }
  const n = a.position.length / 3
  const all = n + b.position.length / 3
  out.index = new (all > 65535 ? Uint32Array : Uint16Array)(a.index.length + b.index.length)
  out.index.set(a.index)
  for (let k = 0; k < b.index.length; k++) out.index[a.index.length + k] = b.index[k] + n
  return out
}
/** Turns packed points into a geometry. Every rover gets its own index. */
export function geometry(T, made) {
  const g = new T.Geometry()
  for (const [name, size] of Object.entries(SIZE))
    g.setAttribute(name, new T.Attribute(made[name], size))
  g.setIndex(new T.Attribute(made.index.slice(), 1))
  g.computeBoundingSphere()
  return g
}

export function bounds(made, part) {
  const min = [9, 9, 9]
  const max = [-9, -9, -9]
  for (let v = part.first * 3; v < part.last * 3; v++) {
    const a = v % 3
    min[a] = Math.min(min[a], made.position[v])
    max[a] = Math.max(max[a], made.position[v])
  }
  return { min, max }
}

/**
 * The lid of a rover for its build: openings for what comes up through it, and the
 * number plate where it has room. Gives a function: openings, a depth of the plate
 * or null for its own place, places. Null when this lid is not known.
 */
function cover(T, lid) {
  let mesh = null
  lid.traverse(o => {
    if (o.geometry?.userData.badgeStart !== undefined) mesh ??= o
  })
  if (!mesh?.geometry.index) return null
  const { attributes, index, userData } = mesh.geometry
  const whole = Object.fromEntries(
    Object.entries(attributes).map(([name, a]) => [name, [a.array.slice(), a.itemSize]]),
  )
  const faces = index.array.slice()
  const from = userData.badgeStart
  let now = '[[],null]'
  return (holes, z, p) => {
    const key = JSON.stringify([holes, z])
    if (key === now) return
    now = key
    const top = cut(whole, faces, 0, from, holes)
    const end = cut(whole, faces, from, faces.length, [])
    const first = top.lists.position.length / 3
    const place = end.lists.position
    if (z !== null && place.length) {
      const depths = place.filter((_, k) => k % 3 === 2)
      const middle = (Math.min(...depths) + Math.max(...depths)) / 2
      const [a, b] = [p.onLid(middle), p.onLid(z)]
      for (let k = 0; k < place.length; k += 3) {
        place[k + 1] += b.y - a.y
        place[k + 2] += b.z - a.z
      }
    }
    const g = new T.Geometry()
    for (const [name, [array, size]] of Object.entries(whole)) {
      const list = top.lists[name].concat(end.lists[name])
      g.setAttribute(name, new T.Attribute(array.constructor.from(list), size))
    }
    const list = [...top.index, ...end.index.map(i => i + first)]
    const wide = first + place.length / 3 > 65535
    g.setIndex(new T.Attribute(new (wide ? Uint32Array : Uint16Array)(list), 1))
    g.computeBoundingSphere()
    const old = mesh.geometry
    Object.assign(g.userData, { ...userData, badgeStart: top.index.length })
    // A plate that is hidden stays hidden.
    if (old.drawRange && old.drawRange.count === old.userData.badgeStart)
      g.setDrawRange(0, top.index.length)
    mesh.geometry = g
    old.dispose()
  }
}

/**
 * Puts a build on a rover. `body` and `lid` are the objects that carry it.
 * levels: one detail, or two for a rover that can be near or far.
 */
export function kit3d(
  T,
  {
    build,
    body,
    lid,
    material,
    mounts = COURIER,
    accent = null,
    levels = [2],
    shadows = true,
    Depth,
  },
) {
  const roof = cover(T, lid)
  let shade = null
  function movingShadow() {
    if (shade) return shade
    shade = new Depth({ depthPacking: 3201 })
    shade.onBeforeCompile = shader => {
      shader.uniforms.snout = material.userData.rig.snout
      shader.vertexShader =
        'uniform vec4 snout;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SLIDE)
    }
    shade.customProgramCacheKey = () => 'track-guard'
    return shade
  }
  let wearing = null
  let made = []
  let meshes = [] // { side, level, mesh }
  let list = []
  let flying = null
  let near = 0
  const lost = new Set()
  const kit = {
    nozzles: [],
    pipes: [],
    get build() {
      return wearing
    },
    get parts() {
      return list
    },
    get away() {
      return near > 0
    },
  }

  function clear() {
    for (const m of meshes) {
      m.mesh.removeFromParent()
      m.mesh.geometry.dispose()
    }
    meshes = []
  }
  // dark: a simple shape that throws the shadow in place of the fine one.
  function mesh(data, side, dark = null) {
    const g = geometry(T, dark ? twin(data, dark) : data)
    const m = new T.Mesh(g, material)
    if (dark) {
      const [fine, rough] = [data.index.length, dark.index.length]
      g.setDrawRange(0, fine)
      m.onBeforeShadow = () => g.setDrawRange(fine, rough)
      m.onAfterShadow = () => g.setDrawRange(0, fine)
    }
    m.name = side === 'lid' ? 'Kit on the lid' : 'Kit'
    m.castShadow = shadows
    m.receiveShadow = true
    return m
  }
  function assemble() {
    clear()
    const p = places(mounts)
    made = levels.map(level => shape(wearing, level, mounts, accent))
    roof?.(made[0].holes, made[0].plate, p)
    // How far the lid can open before it hits what comes through it, or null.
    kit.play = made[0].play
    const rough = shadows && levels[0] > 0 ? shape(wearing, 0, mounts, accent) : null
    made.forEach((m, level) => {
      for (const side of ['body', 'lid']) {
        if (!m[side].index.length) continue
        const dark = level ? null : rough?.[side]
        const one = mesh(m[side], side, dark)
        one.visible = level === near
        one.castShadow = shadows && !level
        if (
          Depth &&
          one.castShadow &&
          side === 'body' &&
          wearing.kit >= 2 &&
          (mounts.track || wearing.tire === 'tracks')
        )
          one.customDepthMaterial = movingShadow()
        ;(side === 'lid' ? lid : body).add(one)
        meshes.push({ side, level, mesh: one, dark })
      }
    })
    list = ['body', 'lid'].flatMap(side =>
      made[0][side].parts.map(p => ({
        name: p.name,
        line: p.line,
        title: p.title,
        mass: p.mass,
        breaks: p.breaks,
        where: p.where,
        lid: side === 'lid',
        get lost() {
          return lost.has(p.name)
        },
        ...bounds(made[0][side], p),
      })),
    )
    kit.nozzles = made[0].nozzles
    kit.pipes = made[0].pipes
    for (const name of [...lost]) paint(name, true)
  }
  // Takes a part out of the mesh, or puts it back.
  function paint(name, gone) {
    for (const { side, level, mesh: m, dark } of meshes) {
      const data = made[level][side]
      const { index } = m.geometry
      const change = (from, at, base) => {
        for (const p of from.parts) {
          if (p.name !== name) continue
          for (let k = p.start; k < p.end; k++)
            index.array[at + k] = (gone ? p.first : from.index[k]) + base
          index.needsUpdate = true
        }
      }
      change(data, 0, 0)
      if (dark) change(dark, data.index.length, data.position.length / 3)
    }
  }
  /** A copy of parts in their place, with its own origin. */
  function copy(names) {
    const set = new Set(names)
    const out = []
    for (const side of ['body', 'lid']) {
      const data = made[near][side]
      const parts = data.parts.filter(p => set.has(p.name))
      if (!parts.length) continue
      const from = Math.min(...parts.map(p => p.first))
      const to = Math.max(...parts.map(p => p.last))
      const index = parts.flatMap(p => [...data.index.subarray(p.start, p.end)].map(i => i - from))
      const cut = { index: new Uint16Array(index) }
      for (const [key, size] of Object.entries(SIZE))
        cut[key] = data[key].slice(from * size, to * size)
      const b = parts
        .map(p => bounds(data, p))
        .reduce((a, c) => ({
          min: a.min.map((v, k) => Math.min(v, c.min[k])),
          max: a.max.map((v, k) => Math.max(v, c.max[k])),
        }))
      out.push({ side, cut, ...b, middle: b.min.map((v, k) => (v + b.max[k]) / 2) })
    }
    return out
  }

  kit.wear = (next, { show } = {}, at = mounts) => {
    mounts = at
    const before = new Set(list.map(p => p.name + p.title))
    wearing = next
    lost.clear()
    land()
    assemble()
    if (!show) return
    const fresh = list.filter(p => p.line === show)
    const some = fresh.filter(p => !before.has(p.name + p.title))
    const names = (some.length ? some : fresh).map(p => p.name)
    if (!names.length) return
    const pieces = copy(names).map(c => {
      const m = mesh(c.cut, c.side)
      ;(c.side === 'lid' ? lid : body).add(m)
      return { m, push: [0, 0, 0], ...c }
    })
    for (const name of names) paint(name, true)
    for (const p of pieces) {
      const [x, y, z] = [p.middle[0], p.middle[1] - 0.3, p.middle[2]]
      const l = Math.hypot(x, y, z) || 1
      // Things on both sides come from behind or from above, not from one side.
      p.push = [x / l, Math.max(0.12, y / l), z / l].map(v => v * 0.16)
    }
    flying = { t: 0, names, pieces }
  }
  function land() {
    if (!flying) return
    for (const p of flying.pieces) {
      p.m.removeFromParent()
      p.m.geometry.dispose()
    }
    for (const name of flying.names) if (!lost.has(name)) paint(name, false)
    flying = null
  }
  kit.hide = (name, on = true) => {
    if (on === lost.has(name)) return
    if (on) lost.add(name)
    else lost.delete(name)
    paint(name, on)
  }
  kit.at = () => mounts
  kit.gone = name => lost.has(name)
  kit.mend = () => {
    for (const name of [...lost]) kit.hide(name, false)
  }
  /** A copy of a part in its place, ready to fly. Its origin is its middle. */
  kit.piece = name => {
    const [c] = copy([name])
    if (!c) return null
    const p = c.cut.position
    // Things that turn keep the point they turn around.
    for (let k = 0; k < p.length; k++) p[k] -= c.middle[k % 3]
    for (let k = 3; k < c.cut.finish.length; k += 4) if (c.cut.finish[k] < -0.5) c.cut.finish[k] = 8
    // Freeze the last suspension pose on a detached guard. Its material
    // is shared with the rover, but its flight no longer follows the axle.
    if (c.cut.uv[0] === GUARD_UV) {
      const lift = material.userData?.rig?.snout?.value
      if (lift) c.middle[1] += c.cut.uv[1] < 0 ? lift.z : lift.w
      c.cut.uv.fill(-1)
    }
    const m = mesh(c.cut, c.side)
    const on = c.side === 'lid' ? lid : body
    on.updateWorldMatrix(true, false)
    m.matrix.copy(on.matrixWorld)
    m.matrix.decompose(m.position, m.quaternion, m.scale)
    m.position.set(...c.middle).applyMatrix4(on.matrixWorld)
    return m
  }
  /** 0 near, 1 far. */
  kit.level = k => {
    k = clip(k, 0, levels.length - 1)
    if (k === near) return
    near = k
    for (const m of meshes) m.mesh.visible = m.level === near
  }
  kit.fly = dt => {
    if (!flying) return false
    flying.t += dt
    const t = clip(flying.t / 0.42)
    // In quickly, a little too far, and it locks.
    const s = 1.9
    const q = 1 - t
    const out = q * q * ((s + 1) * q - s)
    for (const p of flying.pieces) {
      p.m.position.set(...p.push.map(v => v * out))
      p.m.visible = true
    }
    if (t >= 1) land()
    return true
  }
  kit.dispose = () => {
    land()
    clear()
    shade?.dispose()
  }
  Object.defineProperty(kit, 'flying', { get: () => !!flying })
  kit.wear(build)
  return kit
}
export { clip, ease }
