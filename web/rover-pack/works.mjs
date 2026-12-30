// What the elements of a circuit look like: water, rails, blocks, bridges over the road
// itself, and everything that moves by the clock of the race. The shapes and the clock
// come from course/shapes.mjs, so a rover hits exactly what one sees.
import { boxed } from './course/live.mjs'
import { clamp, smooth } from './course/math.mjs'

const TIMBER = 19
const METAL = 10
const CONCRETE = 9
const PLASTER = 16
const STONE = 8
const SNOW = 5
const ICE = 6
const WHITE = 0xf4efe2
const ORANGE = 0xff6a1a
const DARK = 0x2b3038
const LOADS = [0xd9542b, 0x2f6fa8, 0xe0a52c, 0x3d8a5a, 0xb8bcc0]
const SEASIDE = new Set(['beach', 'pier', 'dock', 'market', 'cliff'])
const REACH = 7 // metres that a cut in the road goes on beside it
const around = (v, n) => ((v % n) + n) % n
const mix = (a, b, t) => a + (b - a) * t

/** Where the road is a bridge over itself or runs under one. Kept on the nodes. */
export function crossings(track) {
  const { nodes, step } = track
  if (track.decked !== undefined) return track.decked
  const n = nodes.length
  const reach = Math.ceil(4.6 / step)
  let any = false
  for (let k = 0; k < n; k++) {
    if (!nodes[k].over) continue
    any = true
    for (let o = -reach; o <= reach; o++) nodes[around(k + o, n)].deck = true
  }
  if (any)
    for (const [k, a] of nodes.entries()) {
      if (a.over) continue
      for (let m = 0; m < n; m += 3) {
        const b = nodes[m]
        if (!b.over || Math.abs(m - k) < 40 || b.floor - a.floor < 0.9) continue
        if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 < (b.width + 1.4) ** 2) a.under = true
      }
    }
  track.decked = any
  return any
}

export function works(T, W, n) {
  const { track } = n
  const { nodes, length, step, shapes, solids, pools } = track
  const { tone, up, vec } = W
  const node = s => nodes[Math.floor(around(s, length) / step) % nodes.length]
  const at = (s, d, h = 0) => {
    const p = track.sample(s, d)
    const v = vec(p.x, p.y + h, p.z)
    v.yaw = p.yaw
    return v
  }
  /** A place at a height of its own, also beside the road. */
  const level = (s, d, y) => {
    const p = track.sample(s)
    const v = vec(p.x + Math.cos(p.yaw) * d, y, p.z + Math.sin(p.yaw) * d)
    v.yaw = p.yaw
    return v
  }
  const { theme, region } = track
  const snow = region === 3 || theme === 'ice'
  let sum = 0
  for (const a of nodes) sum += a.curve * step
  // The sea lies outside of the loop.
  const outer = sum < -1 ? 1 : -1
  const moving = []
  let root = null
  const posts = nodes.filter((_, k) => k % 10 === 0 && !nodes[k].deck)
  /** Cuts in the road that go on beside it: from, to in metres of the road. */
  const cuts = shapes
    .filter(l => l.pools?.some(p => p.deep))
    .flatMap(l => l.pools.filter(p => p.deep).map(p => ({ l, p, s: l.s + p.from, e: l.s + p.to })))
  const inside = (list, s, more = 0) =>
    list.find(c => around(s - c.s + more, length) <= c.e - c.s + 2 * more)

  // ---- the land ----
  /** A calm height between all parts of the road. */
  function hills(x, z) {
    let total = 0
    let all = 0
    for (const p of posts) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2 + 1
      const w = 1 / (d * d)
      total += p.floor * w
      all += w
    }
    return total / all
  }
  function land(x, z, _, distance, sea) {
    const near = n.nearest(x, z)
    const { sample: a, side } = near
    const edge = n.edge(a.s, side).y
    const rough =
      0.48 * Math.sin(x * 0.48 + Math.cos(z * 0.32)) +
      0.34 * Math.cos(z * 0.79 - x * 0.23) +
      0.19 * Math.sin(x * 1.72 - z * 0.34)
    let y = edge - 0.22 - 0.31 * (1 - smooth((distance + 0.8) / 1.9))
    const cut = inside(cuts, a.s, 0.3)
    const far = cut ? smooth((distance - REACH) / 3) : smooth((distance - 0.9) / 4.2)
    if (far > 0) {
      const tall = theme === 'pit' ? 3 : theme === 'cliff' ? 2.4 : region === 2 ? 1.6 : 0.8
      const hill = hills(x, z) - 0.3 + (0.45 + rough * 0.6) * tall * smooth((distance - 1.5) / 5)
      y = mix(y, hill, far)
    }
    const coast = side === outer && (SEASIDE.has(theme) || region === 1 || region === 4)
    const shore = theme === 'pier' || theme === 'market' ? 1 : theme === 'dock' ? 6.5 : 3 + rough
    if (coast) y = mix(y, sea - 1.15, smooth((distance - shore) / 4.6))
    else y = Math.max(y, cut ? y : sea + 0.12)
    // Under a road that leans or curves up, and in a hole, the land keeps below all of it:
    // the net of the land is about a metre wide, the strip beside the road hides the rest.
    if (distance < 1.5) {
      const d = side * (a.width + distance)
      const lane = v => Math.max(-a.width, Math.min(a.width, v))
      for (const s of [a.s - 1.1, a.s, a.s + 1.1])
        for (const o of [0, 0.7, 1.4, 2.1])
          y = Math.min(y, track.sample(s, lane(d - side * o)).y - 0.34)
    }
    const out = Math.hypot(x - n.center.x, z - n.center.z)
    if (distance > 7) {
      const rim = smooth((out - n.radius * 0.9) / (n.radius * 0.1 + 14))
      y = mix(y, sea - 1.5, rim * smooth((distance - 7) / 4))
    }
    return y
  }
  /** What stands along the edge of the road. */
  function verge(s, side) {
    const a = node(s)
    if (a.deck) return 'rail'
    if (a.under) return 'wall'
    if (inside(cuts, s, 1.2)) return 'bank'
    const u = around(s, length) / length
    const sea = side === outer
    if (theme === 'pier') return sea || (u > 0.24 && u < 0.42) ? 'quay' : 'planter'
    if (theme === 'beach') return 'sand'
    if (theme === 'pit') return 'quarry'
    if (region === 2) return 'grove'
    if (snow || region === 3) return 'snow'
    if (theme === 'dock') return sea && u > 0.4 && u < 0.8 ? 'quay' : 'dock'
    if (theme === 'market') return sea ? 'quay' : 'planter'
    if (theme === 'cliff') return sea ? 'rail' : 'planter'
    if (theme === 'glass') return sea && u < 0.38 ? 'glass' : 'planter'
    return sea && u > 0.58 && u < 0.77 && theme !== 'park' ? 'rail' : 'planter'
  }

  // ---- what stands still ----
  const colour = k => LOADS[around(k, LOADS.length)]
  const middle = b => {
    const v = vec(b.x, (b.y0 + b.y1) / 2, b.z)
    v.yaw = b.yaw
    return v
  }
  const LOOKS = {
    rail(b, out, k) {
      const c = middle(b)
      const top = b.y1
      out.box(vec(c.x, top - 0.09, c.z), 0.1, 0.15, b.hz * 2, b.yaw, k % 2 ? WHITE : ORANGE, 16)
      out.box(vec(c.x, top - 0.31, c.z), 0.06, 0.09, b.hz * 2, b.yaw, WHITE, TIMBER)
      out.box(vec(c.x, (b.y0 + top) / 2 - 0.05, c.z), 0.09, top - b.y0, 0.09, b.yaw, DARK, METAL)
    },
    island(b, out, k) {
      const c = middle(b)
      const wide = b.hx * 2
      const high = b.y1 - b.y0
      if (theme === 'dock' || theme === 'tunnel' || theme === 'market') {
        out.box(c, wide, high, b.hz * 2, b.yaw, colour(Math.floor(k / 3)), METAL)
        out.box(vec(c.x, b.y1 + 0.02, c.z), wide + 0.05, 0.06, b.hz * 2, b.yaw, DARK, METAL)
        return
      }
      const stone = snow ? 0xdfe7ee : region === 2 ? 0x8d8a80 : 0xd9cdb8
      out.box(c, wide, high, b.hz * 2, b.yaw, stone, region === 2 ? STONE : CONCRETE)
      out.box(
        vec(c.x, b.y1 + 0.03, c.z),
        Math.max(0.1, wide - 0.16),
        0.07,
        b.hz * 2,
        b.yaw,
        snow ? 0xffffff : 0x5c5040,
        snow ? SNOW : 4,
      )
      if (snow || wide < 0.35) return
      const p = vec(c.x, b.y1, c.z)
      p.yaw = b.yaw
      W.bush(n, p, 0.4 + 0.22 * ((k * 7) % 3), region === 1 ? 5 : k % 4 ? 3 : 4)
    },
    block(b, out, k) {
      const c = middle(b)
      const [w, h, l] = [b.hx * 2, b.y1 - b.y0, b.hz * 2]
      if (snow) {
        out.box(c, w, h, l, b.yaw, 0xc9e6f5, ICE)
        out.box(vec(c.x, b.y1 + 0.05, c.z), w + 0.08, 0.12, l + 0.08, b.yaw, 0xffffff, SNOW)
      } else if (theme === 'dock' || theme === 'market' || theme === 'tunnel') {
        out.box(c, w, h, l, b.yaw, colour(k * 3 + track.id), METAL)
        for (const s of [-1, 1])
          out.box(W.turn(c, (s * w) / 2, 0, 0, b.yaw), 0.07, h + 0.05, l + 0.05, b.yaw, DARK, METAL)
      } else if (region === 2 || theme === 'pier' || region === 1) {
        out.box(c, w, h, l, b.yaw, 0xc99b62, 2)
        for (const y of [b.y1 - 0.06, b.y1 - 0.36])
          out.box(vec(c.x, y, c.z), w + 0.06, 0.08, l + 0.06, b.yaw, 0x8a6238, TIMBER)
      } else {
        out.box(c, w, h, l, b.yaw, 0xd6cab6, CONCRETE)
        out.box(vec(c.x, b.y1 + 0.03, c.z), w + 0.06, 0.07, l + 0.06, b.yaw, WHITE, CONCRETE)
      }
      // The end that points into the road is marked.
      const p = track.sample(b.s)
      const side = Math.sign((b.x - p.x) * Math.cos(p.yaw) + (b.z - p.z) * Math.sin(p.yaw)) || 1
      for (let m = 0; m < 4; m++)
        out.box(
          W.turn(vec(c.x, b.y1 - 0.12 - m * 0.16, c.z), -side * (w / 2), 0, 0, b.yaw),
          0.05,
          0.1,
          l + 0.02,
          b.yaw,
          m % 2 ? WHITE : ORANGE,
        )
    },
    post(b, out) {
      const c = middle(b)
      const r = b.hx * 1.05
      const h = b.y1 - b.y0
      const foot = vec(c.x, b.y0, c.z)
      out.rod(foot, up(foot, h), r, region === 2 ? 0x7a5c3e : 0xcfc8ba, region === 2 ? 2 : 9, r, 10)
      for (const y of [0.35, 0.65])
        out.rod(
          vec(c.x, b.y1 - y, c.z),
          vec(c.x, b.y1 - y + 0.13, c.z),
          r + 0.015,
          ORANGE,
          16,
          r + 0.015,
          10,
        )
      n.batch('light', c).rod(
        vec(c.x, b.y1, c.z),
        vec(c.x, b.y1 + 0.09, c.z),
        r * 0.7,
        tone(0xffc37a, 2.4),
        16,
        r * 0.5,
        8,
      )
    },
    /** The tip of a rail or an island. */
    nose(b, out) {
      const c = middle(b)
      const [w, high] = [b.hx * 2, b.y1 - b.y0]
      out.box(c, w, high, w, b.yaw, ORANGE)
      for (const y of [0.1, 0.34])
        out.box(vec(c.x, b.y1 - y, c.z), w + 0.02, 0.11, w + 0.02, b.yaw, WHITE)
      n.batch('light', c).box(
        vec(c.x, b.y1 + 0.05, c.z),
        w * 0.6,
        0.09,
        w * 0.6,
        b.yaw,
        tone(0xffb060, 2.4),
      )
    },
    '': () => {},
  }

  /** A stripe across the road. */
  function stripe(l, q, from, to, deep = 0.22) {
    const s = l.s + q
    const out = n.batch('structure', at(s, 0))
    const count = Math.max(2, Math.round((to - from) / 0.42))
    for (let k = 0; k < count; k++) {
      const a = mix(from, to, k / count)
      const b = mix(from, to, (k + 1) / count)
      const p = (d, o) => at(s + o, d, 0.014)
      out.quad(p(a, -deep), p(b, -deep), p(b, 0), p(a, 0), k % 2 ? WHITE : ORANGE)
    }
  }
  /** Beams along both edges of a plank bridge and piles under it. */
  function plank(l, mark) {
    const count = Math.max(2, Math.round(mark.long / 1.1))
    for (let k = 0; k < count; k++) {
      const s = l.s + (k * mark.long) / count
      const e = l.s + ((k + 1) * mark.long) / count
      for (const side of [-1, 1]) {
        const d = mark.d + side * (mark.wide / 2 - 0.04)
        const [a, b] = [at(s, mark.d), at(e, mark.d)]
        const [p, q] = [level(s, d, a.y + 0.03), level(e, d, b.y + 0.03)]
        const out = n.batch('structure', p)
        out.beam(p, q, 0.11, 0.14, k % 2 ? 0xe9dcc0 : 0xc79a5e, TIMBER)
        if (mark.deep && k && k % 2 === 0)
          out.rod(up(p, -2.1), up(p, -0.05), 0.08, 0x6b513a, 2, 0.08, 7)
      }
    }
  }
  function marks(l) {
    const w = q => node(l.s + q).width
    const hole = l.air?.[0]
    for (const m of l.marks ?? []) {
      if (m.kind === 'lip' || m.kind === 'far') {
        let from = m.wide ? m.d - m.wide / 2 : -w(m.q) + 0.1
        let to = m.wide ? m.d + m.wide / 2 : w(m.q) - 0.1
        if (hole?.lane) {
          if (hole.side > 0) to = w(m.q) - hole.lane - 0.15
          else from = -w(m.q) + hole.lane + 0.15
        }
        stripe(l, m.kind === 'lip' ? m.q : m.q + 0.75, from, to)
      } else if (m.kind === 'bridge' || m.kind === 'deck') plank(l, m)
      else if (m.kind === 'nose') {
        const p = at(l.s + 0.6, m.d)
        n.batch('structure', p).box(up(p, 0.5), 0.12, 1, 0.12, p.yaw, DARK, METAL)
        n.batch('structure', p).box(up(p, 1.05), 0.62, 0.62, 0.05, p.yaw, ORANGE)
        for (const side of [-1, 1])
          n.batch('light', p).box(
            W.turn(p, side * 0.14, 1.05, -0.04),
            0.07,
            0.36,
            0.02,
            p.yaw,
            tone(0xfff0d0, 1.6),
          )
      }
    }
  }

  /** Steep land beside the road: stones at its foot, roots and tufts over its upper edge. */
  function banks() {
    const roll = n.rand
    const earth =
      theme === 'pit'
        ? 0xb5603f
        : region === 1
          ? 0xc2a070
          : snow
            ? 0x9fb0c0
            : region === 2
              ? 0x7c7a6d
              : 0x8a8069
    const most = n.quality ? 90 : 36
    let count = 0
    for (const side of [-1, 1])
      for (let s = 0.7; s < length && count < most; s += n.quality ? 1.5 : 3) {
        const a = node(s)
        if (a.deck || a.under || inside(cuts, s, 1)) continue
        const spot = o => {
          const d = side * (a.width + o)
          const p = vec(a.x + Math.cos(a.yaw) * d, 0, a.z + Math.sin(a.yaw) * d)
          p.y = n.height(p.x, p.z)
          return p
        }
        // The foot is where it begins to rise, the edge where it is level again.
        let foot = 0
        let last = spot(0.7)
        for (let o = 1.3; o < 6; o += 0.6) {
          const p = spot(o)
          const near = n.nearest(p.x, p.z)
          if (near.distance < Math.min(0.9, o - 0.3)) break
          const rise = (p.y - last.y) / 0.6
          if (rise > 1 && !foot) {
            foot = o - 0.6
            const b = spot(foot + (roll() - 0.3) * 0.5)
            W.rock(n, b, 0.28 + roll() * 0.4, 0.2 + roll() * 0.34, earth, snow)
            count++
          } else if (foot && rise < 0.55) {
            if (o - foot > 1 && !snow && roll() < 0.8) {
              const b = spot(o - 0.5 + (roll() - 0.5) * 0.5)
              W.bush(n, b, 0.45 + roll() * 0.5, region === 1 ? 5 : roll() < 0.6 ? 4 : 3)
              count++
            }
            break
          }
          last = p
        }
      }
  }

  /** The bridge where the road crosses itself: its sides, its bottom, the walls that carry it. */
  function bridge() {
    const every = Math.max(1, Math.round(0.9 / step))
    const wall = region === 2 ? 0x8f8c84 : region === 1 ? 0xd9c3a0 : snow ? 0xb9c3cf : 0xb7a48f
    for (let k = 0; k < nodes.length; k += every) {
      const a = nodes[k]
      if (!a.deck) continue
      const b = nodes[(k + every) % nodes.length]
      const open = a.over && b.over
      const p = (o, d, y) => level(o.s, d, o.floor + (o.slope || 0) * d + y)
      const out = n.batch('structure', a)
      for (const side of [-1, 1]) {
        const [da, db] = [side * (a.width + 0.16), side * (b.width + 0.16)]
        const quad = (y0, y1, c, tile) => {
          const list = [p(a, da, y0), p(b, db, y0), p(b, db, y1), p(a, da, y1)]
          if (side > 0) list.reverse()
          out.quad(...list, c, tile, b.s > a.s ? b.s - a.s : 0.9, (y1 - y0) * 0.6, a.s, y0)
        }
        quad(-0.5, -0.02, 0xd8d2c6, CONCRETE)
        if (!open) quad(-4.6, -0.5, wall, STONE)
      }
      if (open)
        out.quad(
          p(a, -a.width, -0.5),
          p(a, a.width, -0.5),
          p(b, b.width, -0.5),
          p(b, -b.width, -0.5),
          0x8c867c,
          CONCRETE,
          a.width,
          1,
        )
      // A wall across, where the open part begins and ends.
      if (!!a.over !== !!b.over) {
        const c = a.over ? b : a
        const list = [
          p(c, -c.width, -4.6),
          p(c, c.width, -4.6),
          p(c, c.width, -0.4),
          p(c, -c.width, -0.4),
        ]
        out.quad(...list, wall, STONE, c.width * 1.2, 2.4)
        out.quad(...list.reverse(), wall, STONE, c.width * 1.2, 2.4)
      }
    }
  }

  // ---- water ----
  const basin = { pos: [], deep: [], tide: [], index: [] }
  function water(pool) {
    const l = shapes[pool.item]
    const rows = Math.max(3, Math.round(pool.length / 0.7))
    const wide = node(pool.s).width + (pool.deep ? REACH + 1.5 : 2.6)
    const bend = Math.abs(node(pool.s + pool.length / 2).curve)
    const reach = Math.min(wide, bend > 0.02 ? 0.85 / bend : 99)
    const columns = Math.round((reach * 2) / 0.6)
    const first = basin.pos.length / 3
    const y = pool.y - (pool.rise ? pool.level : 0)
    for (let r = 0; r <= rows; r++)
      for (let c = 0; c <= columns; c++) {
        const s = pool.s + (r / rows) * pool.length
        const d = mix(-reach, reach, c / columns)
        const p = level(s, d, y)
        const w = node(s).width
        const ground = Math.abs(d) < w ? track.sample(s, d).y : n.height(p.x, p.z)
        basin.pos.push(p.x, y, p.z)
        basin.deep.push(y - ground)
        basin.tide.push(pool.rise ? 1 : 0)
        if (r && c) {
          const e = first + r * (columns + 1) + c
          const u = e - columns - 1
          basin.index.push(u - 1, u, e, u - 1, e, e - 1)
        }
      }
    if (pool.rise) tide.push({ l, rise: pool.rise })
  }
  const tide = []
  let sea = null
  function flood() {
    if (!basin.index.length) return
    const g = new T.Geometry()
    g.setAttribute('position', new T.Attribute(new Float32Array(basin.pos), 3))
    g.setAttribute('deep', new T.Attribute(new Float32Array(basin.deep), 1))
    g.setAttribute('tide', new T.Attribute(new Float32Array(basin.tide), 1))
    g.setIndex(basin.index)
    g.computeBoundingSphere()
    sea = new T.Shader({
      transparent: true,
      depthWrite: false,
      side: 2,
      vertexShader: WATER_V,
      fragmentShader: WATER_F,
      uniforms: {
        seconds: n.clock,
        rise: { value: 0 },
        swell: { value: n.maps.noise },
        sky: { value: new T.Color(n.style.horizon) },
        deepest: { value: new T.Color(n.style.late ? 0x0c2230 : snow ? 0x2a5672 : 0x155266) },
        solar: { value: n.style.sunDir },
        flare: { value: new T.Color(n.style.sunColor).multiplyScalar(n.style.late ? 0.4 : 1) },
        fog: { value: n.scene.fog?.color ?? new T.Color(n.style.horizon) },
      },
    })
    const m = new T.Mesh(g, sea)
    m.name = 'Water in the road'
    m.renderOrder = 1
    m.matrixAutoUpdate = false
    n.root.add(m)
  }

  // ---- what moves ----
  function piece(name, pivot, draw, set, shadow = true) {
    const out = new (n.batch('structure', pivot).constructor)()
    draw(out, vec(0, 0, 0))
    const mesh = out.bake(n.materials.structure)
    mesh.name = name
    mesh.castShadow = shadow && n.quality > 0
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = true
    mesh.rotation.order = 'YXZ'
    mesh.position.set(pivot.x, pivot.y, pivot.z)
    mesh.rotation.y = -pivot.yaw
    root.add(mesh)
    moving.push({ mesh, set, pivot, c: Math.cos(pivot.yaw), s: Math.sin(pivot.yaw) })
    return mesh
  }
  /** Move a mesh d metres across the road and h up. */
  const slide = (m, d, h = 0) =>
    m.mesh.position.set(m.pivot.x + m.c * d, m.pivot.y + h, m.pivot.z + m.s * d)
  const flat = v => Object.assign(v, { yaw: 0 })

  const MOVERS = {
    gate(l, mid) {
      const w = l.frame.width
      for (const side of [-1, 1]) {
        const post = level(mid, side * (w + 0.12), node(mid).floor + node(mid).slope * side * w)
        const out = n.batch('structure', post)
        out.box(up(post, 0.45), 0.24, 1, 0.3, post.yaw, 0xe6e2d8, METAL)
        out.box(up(post, 0.99), 0.3, 0.1, 0.36, post.yaw, DARK, METAL)
        post.y += 0.62
        const long = w - 0.05
        piece(
          'Gate',
          post,
          (o, z) => {
            const parts = 7
            for (let k = 0; k < parts; k++)
              o.box(
                flat(vec(-side * (0.1 + ((k + 0.5) * long) / parts), 0, z.z)),
                long / parts,
                0.13,
                0.07,
                0,
                k % 2 ? WHITE : 0xe33a22,
              )
            o.box(flat(vec(side * 0.22, 0, 0)), 0.34, 0.2, 0.16, 0, DARK, METAL)
          },
          (m, t) => {
            const now = l.state(t)
            const down = now.side === side ? now.down : 0
            m.mesh.rotation.z = -side * (1 - down) * 1.38
          },
        )
      }
    },
    tram(l, mid) {
      const { size } = l.item
      const base = level(mid, 0, node(mid).floor)
      const w = l.frame.width
      const far = w + size + 6
      for (const o of [-0.45, 0.45]) {
        const [a, b] = [level(mid + o, -far, base.y + 0.015), level(mid + o, far, base.y + 0.015)]
        n.batch('structure', base).beam(a, b, 0.07, 0.05, 0xaab0b4, METAL)
      }
      for (const side of [-1, 1]) {
        const p = level(mid - 2.2, side * (w + 0.35), base.y)
        n.batch('structure', p).rod(p, up(p, 2.1), 0.05, DARK, METAL, 0.04, 6)
        n.batch('structure', p).box(up(p, 2.1), 0.5, 0.5, 0.06, p.yaw, WHITE)
      }
      const body = theme === 'market' ? 0xc4372f : snow ? 0x2f6b8f : 0x2f7d5b
      piece(
        'Tram',
        base,
        o => {
          const box = (x, y, z, a, b, c, k, tile) => o.box(flat(vec(x, y, z)), a, b, c, 0, k, tile)
          box(0, 0.62, 0, size, 0.72, 1.36, body, 16)
          box(0, 1.3, 0, size - 0.1, 0.62, 1.3, 0x22303a, 6)
          box(0, 1.72, 0, size, 0.22, 1.38, WHITE, 16)
          box(0, 1.9, 0, size - 0.9, 0.16, 0.9, 0x6b7278, METAL)
          box(0, 0.98, 0, size + 0.02, 0.07, 1.4, WHITE, 16)
          for (let k = 0; k < 5; k++) box(((k - 2) * size) / 5.2, 1.3, 0, 0.1, 0.62, 1.33, body, 16)
          for (const x of [-0.3, 0.3]) box(x * size, 0.2, 0, 0.9, 0.34, 1.1, DARK, METAL)
          for (const x of [-1, 1]) box((x * size) / 2, 0.55, 0, 0.06, 0.14, 0.9, 0xfff0c0, 16)
        },
        (m, t) => {
          const p = l.place(t, w)
          m.mesh.visible = p.on
          slide(m, p.d)
        },
      )
    },
    swing(l, mid) {
      const base = level(mid, 0, node(mid).floor)
      const w = l.frame.width
      const top = 5.2
      const out = n.batch('structure', base)
      const legs = [-1, 1].map(side => level(mid, side * (w + 0.7), base.y - 0.6))
      for (const p of legs) {
        out.beam(p, up(p, top + 0.7), 0.26, 0.26, 0xf0b429, METAL)
        out.box(up(p, 0.75), 0.5, 0.4, 0.5, p.yaw, DARK, METAL)
      }
      out.beam(up(legs[0], top + 0.7), up(legs[1], top + 0.7), 0.3, 0.34, 0xf0b429, METAL)
      const hook = { ...base, y: base.y + top, yaw: base.yaw }
      const long = top - 1.1
      piece(
        'Swinging load',
        hook,
        o => {
          for (const x of [-1, 1])
            o.beam(
              vec(x * 0.06, 0, 0),
              vec(x * l.item.width * 0.42, -long, 0),
              0.03,
              0.03,
              DARK,
              METAL,
            )
          o.box(
            flat(vec(0, -long - 0.5, 0)),
            l.item.width,
            1,
            0.84,
            0,
            colour(track.id + Math.round(l.s)),
            METAL,
          )
          for (const x of [-1, 1])
            o.box(
              flat(vec((x * l.item.width) / 2, -long - 0.5, 0)),
              0.06,
              1.05,
              0.9,
              0,
              WHITE,
              METAL,
            )
        },
        (m, t) => {
          const { d } = l.clock(t, w).load
          const a = Math.asin(clamp(d / (long + 0.6), -0.9, 0.9))
          m.mesh.rotation.z = a
          m.mesh.position.y = m.pivot.y + (long + 0.6) * (1 - Math.cos(a)) * 0.15
        },
      )
    },
    slider(l, mid) {
      const base = level(mid, 0, node(mid).floor)
      const w = l.frame.width
      for (const o of [-0.34, 0.34])
        n.batch('structure', base).beam(
          level(mid + o, -w - 0.5, base.y + 0.02),
          level(mid + o, w + 0.5, base.y + 0.02),
          0.08,
          0.05,
          0x8d949a,
          METAL,
        )
      piece(
        'Sliding crate',
        base,
        o => {
          o.box(
            flat(vec(0, 0.45, 0)),
            l.item.width,
            0.86,
            0.86,
            0,
            snow ? 0x9cc7da : 0xc99b62,
            snow ? ICE : 2,
          )
          for (const x of [-1, 0, 1])
            o.box(
              flat(vec((x * (l.item.width - 0.1)) / 2, 0.46, 0)),
              0.1,
              0.9,
              0.92,
              0,
              ORANGE,
              METAL,
            )
        },
        (m, t) => slide(m, l.clock(t, w).crate.d),
      )
    },
    drawbridge(l) {
      const w = l.frame.width
      for (const side of [-1, 1]) {
        // Two leaves turn about their outer ends and draw back a little.
        const end = level(side < 0 ? l.s : l.s + l.length, 0, 0)
        const from = node(l.s).floor
        const to = node(l.s + l.length).floor
        end.y = side < 0 ? from : to
        const long = l.length / 2
        const tip = (from + to) / 2 - end.y
        const rest = Math.atan2(tip, long)
        piece(
          'Leaf of a bridge',
          end,
          o => {
            const boards = 9
            for (let k = 0; k < boards; k++)
              o.box(
                flat(vec(0, -0.06, side * ((k + 0.5) / boards) * long)),
                w * 2 + 0.1,
                0.12,
                long / boards - 0.03,
                0,
                k % 2 ? 0xb98a58 : 0xa97a4a,
                TIMBER,
              )
            for (const x of [-1, 1])
              o.box(flat(vec(x * w, 0.02, (side * long) / 2)), 0.14, 0.2, long, 0, WHITE, METAL)
            for (let k = 0; k < 12; k++)
              o.box(
                flat(vec(((k + 0.5) / 6 - 1) * w, 0.006, side * (long - 0.16))),
                w / 6,
                0.02,
                0.3,
                0,
                k % 2 ? WHITE : ORANGE,
              )
          },
          (m, t) => {
            const up = l.up(t)
            const a = rest + Math.atan(0.36 * up)
            m.mesh.rotation.x = -side * a
            const back = (l.item.hole / 2) * up
            const z = -side * back * Math.cos(a)
            m.mesh.position.set(
              m.pivot.x - m.s * z,
              m.pivot.y - back * Math.sin(a),
              m.pivot.z + m.c * z,
            )
          },
        )
        for (const x of [-1, 1]) {
          const p = level(side < 0 ? l.s - 0.3 : l.s + l.length + 0.3, x * (w + 0.4), end.y - 0.8)
          n.batch('structure', p).box(up(p, 1.6), 0.5, 3.2, 0.5, p.yaw, 0xcfc4b0, STONE)
          n.batch('structure', p).box(up(p, 3.25), 0.62, 0.14, 0.62, p.yaw, DARK, METAL)
          n.batch('light', p).box(up(p, 3.42), 0.24, 0.2, 0.24, p.yaw, tone(0xffb060, 2.6))
        }
      }
    },
    waves(l) {
      const count = Math.round(l.length / 0.62)
      const g = new (n.batch('structure', l.frame).constructor)()
      const w = l.frame.width
      g.box(
        flat(vec(0, -0.09, 0)),
        w * 2 + 0.16,
        0.18,
        l.length / count - 0.04,
        0,
        0xc08f5a,
        TIMBER,
      )
      for (const x of [-1, 1])
        g.box(flat(vec(x * (w + 0.02), 0.05, 0)), 0.16, 0.14, l.length / count + 0.02, 0, ORANGE)
      const one = g.bake(n.materials.structure)
      const m = new T.Instanced(one.geometry, n.materials.structure, count)
      m.name = 'Floating road'
      m.receiveShadow = true
      m.frustumCulled = false
      const spots = Array.from({ length: count }, (_, k) => {
        const s = l.s + ((k + 0.5) * l.length) / count
        const p = track.sample(s)
        return {
          q: s - l.s,
          x: p.x,
          z: p.z,
          yaw: p.yaw,
          floor: node(s).floor,
          slope: node(s).slope || 0,
        }
      })
      const matrix = new T.Matrix()
      const turn = new T.Quat()
      const place = new T.V3()
      const one3 = new T.V3(1, 1, 1)
      const euler = new T.Mesh().rotation.clone()
      euler.order = 'YXZ'
      const lift = (q, t) => l.moving.lift(clamp(q, 0, l.length), 0, 0, t)
      root.add(m)
      moving.push({
        mesh: m,
        set(_, t) {
          for (let k = 0; k < count; k++) {
            const a = spots[k]
            const rise = (lift(a.q + 0.2, t) - lift(a.q - 0.2, t)) / 0.4
            const y = a.floor + lift(a.q, t)
            euler.set(Math.atan(rise), -a.yaw, Math.atan(a.slope))
            matrix.compose(place.set(a.x, y, a.z), turn.setFromEuler(euler), one3)
            m.setMatrixAt(k, matrix)
          }
          m.instanceMatrix.needsUpdate = true
        },
      })
    },
    belt(l) {
      // Arrows that run with the belt.
      const { a, b, speed } = l.belt
      const way = Math.sign(speed)
      const pitch = 1.6
      const count = Math.max(2, Math.floor(l.length / pitch))
      const g = new (n.batch('light', l.frame).constructor)()
      const c = tone(way > 0 ? 0x2fe07a : 0xff4a30, 1.5)
      const h = Math.min(0.42, (b - a) * 0.22)
      for (const x of [-1, 1]) {
        const p = (u, v) => vec(u, 0, -way * v)
        const list = [p(0, 0.3), p(x * h, -0.1), p(x * h, -0.32), p(0, 0.08)]
        if (x * way > 0) list.reverse()
        g.quad(...list, c)
      }
      const m = new T.Instanced(g.bake(n.materials.light, false).geometry, n.materials.light, count)
      m.name = 'Belt'
      m.frustumCulled = false
      const matrix = new T.Matrix()
      const turn = new T.Quat()
      const Y = new T.V3(0, 1, 0)
      const place = new T.V3()
      const size = new T.V3(1, 1, 1)
      for (const d of [a, b])
        for (let q = 0; q < l.length - 0.4; q += 1.1) {
          const p = at(l.s + q, d, 0.03)
          n.batch('structure', p).beam(
            p,
            at(l.s + Math.min(l.length, q + 1.1), d, 0.03),
            0.09,
            0.06,
            0xd8a51f,
            METAL,
          )
        }
      root.add(m)
      moving.push({
        mesh: m,
        set(_, t) {
          for (let k = 0; k < count; k++) {
            const q = around(k * pitch + t * speed, count * pitch)
            const p = track.sample(l.s + Math.min(l.length - 0.1, q), (a + b) / 2)
            const small = clamp(Math.min(q, l.length - q) / 0.6)
            turn.setFromAxisAngle(Y, -p.yaw)
            matrix.compose(place.set(p.x, p.y + 0.03, p.z), turn, size.set(small, 1, small))
            m.setMatrixAt(k, matrix)
          }
          m.instanceMatrix.needsUpdate = true
        },
      })
    },
    wind(l) {
      // Windsocks: they fill when the gust comes.
      for (let q = 2; q < l.length; q += 9) {
        const side = -l.item.side
        const s = l.s + q
        const p = level(s, side * (node(s).width + 0.5), node(s).floor)
        n.batch('structure', p).rod(up(p, -0.4), up(p, 2.5), 0.045, WHITE, METAL, 0.035, 7)
        p.y += 2.4
        piece(
          'Windsock',
          p,
          o => {
            for (let k = 0; k < 4; k++)
              o.rod(
                vec(k * 0.3, 0, 0),
                vec((k + 1) * 0.3, 0, 0),
                0.17 - k * 0.028,
                k % 2 ? WHITE : ORANGE,
                16,
                0.15 - k * 0.028,
                8,
                false,
              )
          },
          (m, t) => {
            const blow = l.clock(t).gust
            m.mesh.rotation.z = -(1 - blow) * 1.35 + 0.06 * Math.sin(t * 9 + q) * blow
            m.mesh.rotation.y =
              -m.pivot.yaw + (l.item.side < 0 ? Math.PI : 0) + 0.1 * Math.sin(t * 2.3 + q)
          },
          false,
        )
      }
    },
  }

  return {
    outer,
    land,
    verge,
    cuts,
    /** All that stands still goes into the scenery of the game. */
    still() {
      root = new T.Group()
      root.name = 'Works on the road'
      for (const [k, b] of solids.entries())
        (LOOKS[b.look] ?? LOOKS.block)(b, n.batch('structure', b), k)
      for (const l of shapes) {
        marks(l)
        MOVERS[l.type]?.(l, l.s + l.length / 2)
      }
      if (track.decked) bridge()
      banks()
      for (const p of pools) water(p)
      flood()
      n.root.add(root)
    },
    update(time) {
      for (let k = 0; k < moving.length; k++) moving[k].set(moving[k], time)
      if (sea && tide.length) sea.uniforms.rise.value = tide[0].rise(time)
    },
  }
}

/** Keeps rollers of the scenery away from a place: nothing may stand on a moving thing. */
export const busy = (track, l, t) => l.clock(t, l.frame.width).boxes?.map(b => boxed(track, l, b))

const WATER_V = `
  attribute float deep;
  attribute float tide;
  uniform float rise;
  varying float vDeep;
  varying vec3 vSite;
  void main(){
    vDeep=deep+tide*rise;
    vSite=position+vec3(0.,tide*rise,0.);
    gl_Position=projectionMatrix*viewMatrix*vec4(vSite,1.);
  }
`
const WATER_F = `
  varying float vDeep;
  varying vec3 vSite;
  uniform sampler2D swell;
  uniform float seconds;
  uniform vec3 sky;
  uniform vec3 deepest;
  uniform vec3 solar;
  uniform vec3 flare;
  uniform vec3 fog;
  void main(){
    if(vDeep<-.012) discard;
    vec3 eye=cameraPosition-vSite;
    float far=length(eye);
    eye/=far;
    vec2 p=vSite.xz;
    vec3 a=texture2D(swell,p*.17+seconds*vec2(.021,.013)).rgb-.5;
    vec3 b=texture2D(swell,p*.41-seconds*vec2(.017,.034)).rgb-.5;
    vec3 n=normalize(vec3(a.r*.34+b.g*.22,1.,a.g*.34+b.r*.22));
    float rim=pow(1.-clamp(dot(eye,n),0.,1.),3.);
    float glint=pow(max(0.,dot(reflect(-eye,n),solar)),160.);
    float body=smoothstep(0.,.5,vDeep);
    vec3 c=mix(deepest*vec3(1.7,2.1,1.9),deepest,body);
    c=mix(c,sky,.12+.62*rim);
    float line=vDeep+.03*a.b+.012*sin(seconds*1.7+a.r*9.);
    float foam=smoothstep(.055,.012,line)*.75+smoothstep(.62,.78,a.r+b.r+.5)*.25;
    c=mix(c,vec3(.86,.93,.95)*(.35+.65*clamp(sky.g*2.,0.,1.)),foam);
    c+=flare*glint*1.4;
    c=mix(c,fog,smoothstep(60.,220.,far));
    float alpha=mix(.42,.93,max(body,rim));
    gl_FragColor=vec4(c,max(alpha,foam)*smoothstep(-.012,.008,vDeep));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
