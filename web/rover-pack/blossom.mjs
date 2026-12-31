// Flowers. The old ones were flat stars that floated around the ferns. These are
// leaves of a painted picture: clouds of small bougainvillea bracts on arching
// canes for the coast, daisies and bluebells on stems for the wood.
//
// The picture is painted here, point by point, so no file has to be loaded.

import { dice } from './cliffs.mjs'

const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t

/** A square picture with an alpha channel and a few brushes. */
function easel(size, back) {
  const data = new Uint8Array(size * size * 4)
  for (let k = 0; k < size * size; k++) data.set([...back, 0], k * 4)
  const dot = (x, y, a, r, g, b) => {
    if (x < 0 || y < 0 || x >= size || y >= size || a <= 0) return
    const k = (y * size + x) * 4
    data[k] = mix(data[k], r, a)
    data[k + 1] = mix(data[k + 1], g, a)
    data[k + 2] = mix(data[k + 2], b, a)
    data[k + 3] = Math.max(data[k + 3], a * 255)
  }
  /** A leaf from (x, y) in the direction `turn`; `round` 0 is narrow at both ends. */
  const leaf = (x, y, long, wide, turn, [r, g, b], light, round = 0.5) => {
    const [x0, y0, l, w] = [x * size, y * size, long * size, wide * size]
    const c = Math.cos(turn)
    const s = Math.sin(turn)
    const reach = Math.ceil(l + w)
    for (let j = -reach; j <= reach; j++)
      for (let i = -reach; i <= reach; i++) {
        const u = (i * c + j * s) / l
        if (u < 0 || u > 1) continue
        const v = -i * s + j * c
        const half = (w / 2) * Math.sin(Math.PI * u ** mix(1, 0.62, round)) ** mix(1, 0.6, round)
        const inside = half - Math.abs(v)
        if (inside <= -0.5) continue
        const vein = 1 - 0.22 * clamp(1.4 - Math.abs(v) * (260 / size))
        const curl = 0.8 + 0.3 * u + (0.16 * v) / Math.max(1, half)
        const k = light * vein * curl
        dot(Math.round(x0 + i), Math.round(y0 + j), clamp(inside + 0.5), r * k, g * k, b * k)
      }
  }
  const stem = (points, wide, colour, light) => {
    for (let k = 0; k + 1 < points.length; k++) {
      const [a, b] = [points[k], points[k + 1]]
      const parts = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * size)
      for (let q = 0; q <= parts; q++) {
        const [x, y] = [mix(a[0], b[0], q / parts) * size, mix(a[1], b[1], q / parts) * size]
        const w = Math.max(0.8, wide * size)
        for (let i = -Math.ceil(w); i <= w; i++) {
          const f = light * (1 - (0.35 * i) / w)
          const cover = clamp(w / 2 + 0.6 - Math.abs(i))
          dot(Math.round(x + i), Math.round(y), cover, ...colour.map(v => v * f))
        }
      }
    }
  }
  return { data, leaf, stem }
}

/** A cloud of bougainvillea. The bracts are grey: each plant gives them its colour. */
export function bougainvillea(size, roll) {
  const { data, leaf, stem } = easel(size, [150, 150, 150])
  const GREEN = [70, 104, 44]
  // Canes rise from the foot and hang over at their ends; flowers sit along them.
  const canes = []
  for (let q = 0; q < 15; q++) {
    const way = (q / 14 - 0.5) * 2 + (roll() - 0.5) * 0.2
    const high = 0.86 - 0.42 * way * way + (roll() - 0.5) * 0.12
    const points = []
    for (let k = 0; k <= 12; k++) {
      const t = k / 12
      const x = 0.5 + way * 0.44 * t ** 0.85 + 0.012 * Math.sin(t * 9 + q)
      const y = 0.99 - high * Math.sin(t * (1.9 + 0.35 * Math.abs(way))) ** 0.9
      points.push([x, y])
    }
    canes.push(points)
    stem(points, 0.006, [92, 66, 44], 0.9)
  }
  const along = () => {
    const cane = canes[Math.floor(roll() * canes.length)]
    const t = 0.16 + 0.84 * roll() ** 0.7
    const k = Math.min(11, Math.floor(t * 12))
    const f = t * 12 - k
    const spread = 0.055 * (1.15 - t * 0.6)
    return [
      mix(cane[k][0], cane[k + 1][0], f) + (roll() + roll() - 1) * spread,
      mix(cane[k][1], cane[k + 1][1], f) + (roll() + roll() - 1) * spread,
      t,
    ]
  }
  const many = size > 300 ? 1 : 0.62
  const scale = size > 300 ? 1 : 1.3
  for (let q = 0; q < 460 * many; q++) {
    const [x, y] = along()
    leaf(x, y, 0.036 * scale, 0.02 * scale, roll() * TAU, GREEN, 0.45 + roll() * 0.75, 0.4)
  }
  // Three bracts like paper around a small white flower.
  for (let q = 0; q < 640 * many; q++) {
    const [x, y, t] = along()
    if (t < 0.24 && roll() < 0.8) continue
    const deep = q / (640 * many) // the last ones lie on top and are light
    const light = (0.5 + 0.42 * deep) * (0.86 + 0.2 * roll()) * (1.12 - 0.3 * y)
    const turn = roll() * TAU
    const long = (0.019 + roll() * 0.009) * scale
    for (let k = 0; k < 3; k++) {
      const a = turn + (k * TAU) / 3 + (roll() - 0.5) * 0.4
      const f = light * (0.88 + 0.12 * k)
      leaf(x, y, long, long * 0.86, a, [246, 246, 246], f, 0.9)
    }
    if (roll() < 0.4) leaf(x - 0.003, y, 0.007 * scale, 0.006 * scale, 0, [255, 236, 170], 1, 1)
  }
  return data
}

/** Daisies and bluebells between blades of grass. */
export function meadow(size, roll) {
  const { data, leaf, stem } = easel(size, [96, 122, 62])
  for (let q = 0; q < 90; q++) {
    const x = 0.5 + (roll() - 0.5) * 0.62
    const tall = 0.2 + roll() * 0.42
    const lean = (x - 0.5) * 0.9 + (roll() - 0.5) * 0.5
    leaf(x, 0.995, tall, 0.018, -Math.PI / 2 + lean, [84, 126, 52], 0.5 + roll() * 0.7, 0.1)
  }
  for (let q = 0; q < 22; q++) {
    const foot = 0.5 + (roll() - 0.5) * 0.5
    const x = clamp(foot + (roll() - 0.5) * 0.5, 0.07, 0.93)
    const y = 0.1 + roll() * 0.42
    const bell = q % 3 === 0
    const middle = [mix(foot, x, 0.35), mix(1, y, 0.6)]
    stem([[foot, 1], middle, [x, y]], 0.006, [86, 118, 56], 0.9)
    if (bell) {
      for (let k = 0; k < 7; k++) {
        const side = k % 2 ? 1 : -1
        const to = [x + side * 0.012 + (middle[0] - x) * k * 0.06, y + k * 0.03]
        for (const e of [-0.35, 0, 0.35])
          leaf(to[0], to[1], 0.036, 0.016, Math.PI / 2 + e - side * 0.5, [112, 112, 214], 1, 0.7)
      }
      continue
    }
    const r = 0.034 + roll() * 0.014
    const petals = 13
    for (let k = 0; k < petals; k++) {
      const a = (k / petals) * TAU + roll() * 0.2
      leaf(x, y, r * (0.75 + 0.25 * Math.abs(Math.cos(a))), 0.015, a, [250, 248, 240], 0.98, 0.8)
    }
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU
      leaf(x, y, 0.013, 0.01, a, [246, 190, 52], 0.8 + 0.3 * roll(), 1)
    }
  }
  return data
}

// Colours of whole hedges on the coast: one goes on for some metres.
const HEDGE = [0xd4287c, 0xe8559a, 0xf0653a, 0xb03bb0, 0xf6e9ea, 0xd4287c]

/**
 * All flowers of an island: `add(place, size)` while the scenery is built, then
 * `finish()` makes one mesh.
 */
export function blossom(T, W, n) {
  const { track, quality } = n
  const coast = track.region === 1
  const list = []
  let count = 0
  const roll = W.dice(track.id * 311 + 77)
  return {
    /** A plant: `p` is its foot, `size` the size of the fern below it. */
    add(p, size) {
      count++
      if (!coast) return void list.push({ p, size: size * 0.95, tone: 0xffffff })
      // On the coast they come in groups of a few metres with one colour, and
      // between the groups one sees the land and the sea.
      const group = Math.floor(count / 7)
      if (dice(group, track.id) < 0.3 || dice(count, 3) < 0.22) return
      const tone = HEDGE[Math.floor(dice(group, 5) * HEDGE.length)]
      const edge = Math.sin((((count % 7) + 0.5) / 7) * Math.PI)
      list.push({ p: W.off(p, 0, -0.3, 0), size: (0.95 + 0.6 * edge) * (0.8 + 0.4 * size), tone })
    },
    finish() {
      if (!list.length) return null
      const size = quality ? 512 : 256
      const paint = (coast ? bougainvillea : meadow)(size, W.dice(coast ? 41 : 42))
      const map = new W.Data(paint, size, size)
      map.colorSpace = 'srgb'
      map.generateMipmaps = true
      map.minFilter = 1008
      map.magFilter = 1006
      map.anisotropy = quality ? 4 : 1
      map.needsUpdate = true
      // Three leaves cross each other: each bends back at the top.
      const g = new T.Geometry()
      const at = []
      const uv = []
      const index = []
      const cards = coast ? 4 : 3
      for (let k = 0; k < cards; k++) {
        const a = (k / cards) * Math.PI + 0.3
        const first = at.length / 3
        for (let j = 0; j < 3; j++)
          for (const u of [-0.5, 0, 0.5]) {
            const v = j / 2
            const back = 0.16 * v * v * (k % 2 ? 1 : -1) + 0.1 * u * u * 4 * (k % 2 ? -1 : 1)
            at.push(Math.cos(a) * u - Math.sin(a) * back, v * (1 - 0.1 * u * u * 4))
            at.push(Math.sin(a) * u + Math.cos(a) * back)
            uv.push(k % 2 ? 0.5 - u : 0.5 + u, 1 - v)
          }
        for (const q of [0, 1, 3, 4])
          index.push(
            first + q,
            first + q + 1,
            first + q + 4,
            first + q + 4,
            first + q + 3,
            first + q,
          )
      }
      g.setAttribute('position', new T.Attribute(new Float32Array(at), 3))
      g.setAttribute('uv', new T.Attribute(new Float32Array(uv), 2))
      // Light comes from above for the whole plant: no dark backs.
      const up = at.map((v, k) => (k % 3 === 1 ? 0.8 : v * 0.7))
      g.setAttribute('normal', new T.Attribute(new Float32Array(up), 3))
      g.setIndex(index)
      const material = new W.Lambert({ map, alphaTest: 0.42, side: 2 })
      material.name = 'Flowers'
      material.customProgramCacheKey = () => 'rally-flowers'
      material.onBeforeCompile = s => {
        s.uniforms.seconds = n.clock
        s.vertexShader =
          'uniform float seconds; varying float vHigh;\n' +
          s.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vec2 root_=instanceMatrix[3].xz; vHigh=position.y;
            float gust=sin(seconds*1.3+root_.x*.7+root_.y*.5)+.5*sin(seconds*3.1+root_.x*2.+position.x*5.);
            transformed.xz+=vec2(.022,.014)*gust*position.y*position.y;`,
          )
        s.fragmentShader =
          'varying float vHigh;\n' +
          s.fragmentShader
            .replace(
              '#include <normal_fragment_begin>',
              '#include <normal_fragment_begin>\nnormal=normalize(vNormal);',
            )
            // Leaves are green in the picture; only the grey parts take the colour.
            .replace(
              '#include <color_fragment>',
              `vec3 own=diffuseColor.rgb;
              #include <color_fragment>
              float green=smoothstep(.03,.1,max(own.r,max(own.g,own.b))-min(own.r,min(own.g,own.b)));
              diffuseColor.rgb=mix(diffuseColor.rgb,own,green)*mix(.55,1.08,smoothstep(.0,.6,vHigh));`,
            )
      }
      const mesh = new T.Instanced(g, material, list.length)
      const matrix = new T.Matrix()
      const turn = new T.Quat()
      const Y = new T.V3(0, 1, 0)
      const wide = new T.V3()
      const colour = new T.Color()
      list.forEach(({ p, size: s, tone }, k) => {
        turn.setFromAxisAngle(Y, roll() * TAU)
        const high = s * (coast ? 0.86 : 0.95) * (0.85 + roll() * 0.35)
        mesh.setMatrixAt(k, matrix.compose(p, turn, wide.set(s * (1 + roll() * 0.3), high, s)))
        mesh.setColorAt(k, colour.set(tone))
      })
      mesh.computeBoundingSphere()
      mesh.name = 'Flowers'
      n.root.add(mesh)
      return mesh
    },
  }
}
