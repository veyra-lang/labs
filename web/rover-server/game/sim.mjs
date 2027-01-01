// Cut out of the game page by extract.mjs. Do not edit.
// Circuits, parts and the glue around rally.wasm, exactly as players run them.
/* eslint-disable */
const rt = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
import { entry } from '../../rover-pack/tracks.mjs'
import { WINTER } from '../../rover-pack/winter.mjs'
import { extraCourses } from '../../rover-pack/course/index.mjs'
import { winter } from '../../rover-pack/winter.mjs'
import { known } from '../../rover-pack/tracks.mjs'
import { circuit } from '../../rover-pack/tracks.mjs'
const RoverPack = { entry, WINTER, extraCourses, winter, known, circuit }
export function game(RP = {}) {
  var Wn = (n, e, t) => Math.max(e, Math.min(t, n)),
    Oa = (n, e = 0) => (Number.isFinite(n) ? Wn(n, 0, 1) : e),
    kf = (n, e) => (Number.isInteger(n) && n >= 0 && n <= e ? n : 0),
    gg = [
      [1.06, 0.94, 0.82, 0.53, 0.42, 0.48, 0.29, 0.72, 0.89],
      [0.91, 0.86, 0.81, 0.78, 0.87, 0.65, 0.34, 0.68, 0.94],
      [0.87, 0.83, 0.77, 0.51, 0.58, 0.92, 0.78, 0.64, 0.81],
      [0.85, 0.79, 0.71, 0.91, 0.94, 0.86, 0.47, 0.62, 0.89],
    ],
    h3 = [0.022, 0.033, 0.039, 0.159, 0.192, 0.118, 0.016, 0.045, 0.066]
  function Sh(n = {}) {
    let e = kf(n.tires, 3),
      t = kf(n.motor, 2),
      i = kf(n.battery, 2),
      s = Oa(n.gear, 0.5),
      r = Oa(n.springs, 0.5),
      o = Oa(n.bias, 0.5),
      a = n.wing ? 1 : 0,
      c = n.guard ? 1 : 0,
      l =
        27.1 +
        [0, 0.82, 0.59, 3.55][e] +
        [0, 1.98, 1.14][t] +
        [0, 1.65, 3.63][i] +
        0.23 * a +
        1.19 * c,
      h = 0.82 + 0.36 * s,
      u = [26.9, 33.8, 24.6][t] / h,
      f = [8.98, 8.52, 10.64][t] * h * (e === 3 ? 0.862 : 1),
      d = [...gg[e]],
      p = [93, 133, 185][i] / [1, 1.16, 1.12][t]
    return {
      mass: l,
      topSpeed: f,
      acceleration: (6 * u) / l,
      grip: d,
      range: p,
      torque: u,
      gear: s,
      springs: r,
      bias: o,
      tires: e,
      wing: a,
      guard: c,
      drag: [0, 0.019, 0.016, 0.034][e],
    }
  }
  var Of = new WeakMap(),
    Bf = new WeakMap(),
    u3 = new Set(['race', 'body', 'wheel', 'mast', 'cargo']),
    mg = 844256850,
    ka = 65,
    f3 = new TextDecoder()
  function d3(n) {
    let e = n?.bytes || n
    if (Bf.has(e)) return Bf.get(e)
    let t = e instanceof WebAssembly.Module ? e : new WebAssembly.Module(e),
      i = WebAssembly.Module.customSections(t, 'veyra')[0]
    if (!i) throw Error('Compile rally.vey with metadata enabled.')
    let { arrays: s } = JSON.parse(f3.decode(i)),
      r = { binary: t, arrays: s }
    return (Bf.set(e, r), r)
  }
  function p3(n) {
    let e = new WebAssembly.Instance(n.binary, { math: Math }).exports,
      t = e.memory.buffer,
      i = {},
      s = [],
      r = 0
    for (let o of n.arrays) {
      let [a, c] = o.name.split('.'),
        l = (i[a] ??= {}),
        h = o.ty === 'real' ? Float32Array : Int32Array
      if (((l[c] = new h(t, o.offset, o.size)), u3.has(a))) {
        let u = new Uint8Array(t, o.offset, o.size * 4)
        ;(s.push({ bytes: u, offset: r, kind: o.ty }), (r += u.length))
      }
    }
    return { api: e, data: i, parts: s, size: r }
  }
  function xg(n) {
    if (Of.has(n)) return Of.get(n)
    let e = n.nodes.length
    if (e > 1536 || e < 16 || n.boosts.length > 4)
      throw RangeError('Track exceeds simulation capacity.')
    let t = Math.min(ka - 1, 2 * Math.ceil(Math.max(...n.nodes.map(o => o.width)) / 0.19)),
      i = new Int32Array(e * ka),
      s = new Float32Array(e * ka)
    for (let o = 0; o < e; o++) {
      let a = n.nodes[o].s
      for (let c = 0; c <= t; c++) {
        let l = n.sample(a, ((c * 2) / t - 1) * n.nodes[o].width)
        ;((i[ka * o + c] = l.surface), (s[ka * o + c] = l.y))
      }
    }
    let r = { surface: i, y: s, across: t }
    return (Of.set(n, r), r)
  }
  function m3(n, e) {
    let { nodes: t, boosts: i } = e,
      s = xg(e)
    ;(n.ground.y.set(s.y), n.ground.surface.set(s.surface))
    let r = n.route
    r.pad.fill(-1)
    for (let o = 0; o < t.length; o++) {
      let a = t[o]
      ;((r.x[o] = a.x),
        (r.z[o] = a.z),
        (r.yaw[o] = a.yaw),
        (r.curve[o] = a.curve ?? 0),
        (r.width[o] = a.width),
        (r.rough[o] = a.surface))
      for (let c of e.features || []) {
        if (c.type !== 'fork' && c.type !== 'jump' && c.type !== 'steps') continue
        let l = Math.abs(a.s - c.s) - c.length * 0.5
        l > 2.65 ||
          ((r.split[o] = Wn(1 - l * 0.373, 0, 1) * (c.type === 'fork' ? 1 : 0.58)),
          (r.choice[o] = c.type === 'steps' ? -c.side : c.side))
      }
      for (let c = 0; c < i.length; c++) Math.abs(i[c].s - a.s) < 2.78 && (r.pad[o] = c)
    }
    for (let [o, a] of i.entries())
      ((n.pad.s[o] = a.s),
        (n.pad.d[o] = a.d),
        (n.pad.extent[o] = a.length * 0.5),
        (n.pad.width[o] = a.width * 0.5))
  }
  function g3(n, e, t) {
    let i = (t ^ 890480481) >>> 0
    function s() {
      return ((i = (Math.imul(i, 1664525) + 1013904223) >>> 0), (i >>> 8) / 16777216)
    }
    for (let [r, o] of e.entries()) {
      let a = n.kit
      for (let c of ['mass', 'torque', 'range', 'springs', 'bias', 'wing', 'drag']) a[c][r] = o[c]
      ;((a.free[r] = o.topSpeed),
        (a.plate[r] = o.guard),
        (a.tread[r] = o.tires),
        (a.style[r] = (((r * 5 + ((t >>> 0) % 6)) % 6) + s()) / 6),
        (a.lane[r] = (((r + e.length - 1) % e.length) % 2 === 0 ? -1 : 1) * (0.44 + 0.53 * s())))
      for (let c = 0; c < 9; c++)
        ((n.rubber.grip[9 * r + c] = o.grip[c]),
          (n.rubber.drag[9 * r + c] =
            h3[c] * (c >= 3 && c <= 5 ? [1, 0.78, 0.85, 0.58][o.tires] : 1)))
    }
  }
  function bh(n, e) {
    let t = {}
    for (let [i, s] of Object.entries(n))
      Object.defineProperty(t, i, { enumerable: !0, get: () => s[e] })
    return t
  }
  function x3(n, e, t) {
    let i = bh(n.body, e)
    ;((i.tires = t.tires),
      (i.wheels = Array.from({ length: 6 }, (r, o) => bh({ ...n.wheel, ...n.patch }, e * 6 + o))))
    let s = bh(n.cargo, e)
    return (
      Object.defineProperty(i, 'cargo', { enumerable: !0, get: () => (i.lid === 2 ? s : null) }),
      (i.mast = Array.from({ length: 5 }, () => ({ x: 0, y: 0, z: 0 }))),
      Object.defineProperties(i, {
        mastX: { enumerable: !0, get: () => i.mast[4].x },
        mastZ: { enumerable: !0, get: () => i.mast[4].z },
      }),
      i
    )
  }
  function zf(n, e) {
    let t = n.mast
    for (let i = 0; i < e.length; i++) {
      let s = 0,
        r = 0,
        o = 0,
        a = e[i].mast
      for (let c = 0; c < 4; c++) {
        let l = t.x[i * 4 + c],
          h = t.z[i * 4 + c],
          u = a[c + 1]
        ;((u.x = s += l),
          (u.z = o += h),
          (u.y = r += Math.sqrt(Math.max(0, 0.155 * 0.155 - l * l - h * h))))
      }
    }
  }
  function Vf(n) {
    let e = 2166136261
    for (let t = 0; t < n.length; t++) e = Math.imul(e ^ n[t], 16777619)
    return e >>> 0
  }
  function Ns(n, e, { players: t = [{}], skill: i = 1, laps: s = e.laps, seed: r = 1 } = {}) {
    if (!Array.isArray(t) || t.length < 1 || t.length > 6)
      throw RangeError('A race needs one to six rovers.')
    if (!Number.isInteger(s) || s < 1 || s > 999) throw RangeError('Invalid lap count.')
    let o = d3(n),
      { api: a, data: c, size: l, parts: h } = p3(o),
      u = t.map(b => Sh(b ?? {}))
    if (
      (m3(c, e),
      g3(c, u, r | 0),
      !a.grid(t.length, s, e.nodes.length, e.length, i, e.boosts.length, xg(e).across))
    )
      throw RangeError('Invalid race configuration.')
    a.surveyContacts()
    let f = Vf(
        new TextEncoder().encode(JSON.stringify([e.id, Math.fround(e.length), s, i, r | 0, u])),
      ),
      d = t.map((b, S) => x3(c, S, u[S])),
      p = c.control
    zf(c, d)
    let x = []
    function g() {
      let b = new Uint8Array(12 + l),
        S = new DataView(b.buffer)
      ;(S.setUint32(0, mg, !0), S.setUint32(4, f, !0))
      for (let v of h) b.set(v.bytes, 12 + v.offset)
      return (S.setUint32(8, Vf(b.subarray(12)), !0), b)
    }
    function m(b) {
      if (!(b instanceof Uint8Array) || b.length !== l + 12)
        throw RangeError('Invalid race snapshot size.')
      let S = new DataView(b.buffer, b.byteOffset, b.byteLength)
      if (
        S.getUint32(0, !0) !== mg ||
        S.getUint32(4, !0) !== f ||
        S.getUint32(8, !0) !== Vf(b.subarray(12))
      )
        throw Error('Mismatched or damaged race snapshot.')
      for (let v of h) v.bytes.set(b.subarray(12 + v.offset, 12 + v.offset + v.bytes.length))
      return (a.surveyContacts(), zf(c, d), M)
    }
    function y(b = x) {
      for (let v = 0; v < d.length; v++) {
        let w = b[v]
        ;((p.bot[v] = w == null ? 1 : 0),
          w != null &&
            ((p.steer[v] = Number.isFinite(w.steer) ? Wn(w.steer, -1, 1) : 0),
            (p.throttle[v] = Oa(w.throttle)),
            (p.brake[v] = Oa(w.brake)),
            (p.recover[v] = w.recover ? 1 : 0)))
      }
      let S = a.main()
      return (zf(c, d), S)
    }
    let _ = t.map((b, S) => bh(c.control, S)),
      M = {
        cars: d,
        data: c,
        inputs: _,
        step: y,
        save: g,
        load: m,
        get tick() {
          return c.race.tick[0]
        },
      }
    return M
  }
  function vg(n, e, t, i = 2) {
    let s = typeof t == 'number',
      r = s ? { steer: t } : t
    if (
      !r ||
      i >= 2 ||
      r.recover ||
      e.tipped ||
      e.finished ||
      e.speed < 0.56 ||
      e.grounded === 0 ||
      r.brake > 0.03
    )
      return t
    let o = Number.isFinite(r.steer) ? Wn(r.steer, -1, 1) : 0,
      a = e.speed,
      c = i === 0,
      l = 1.53 + Math.min(10, a) * 0.38,
      h = n.sample(e.s),
      u = n.sample(e.s + l, RP.lead(n, e.s + l, e.d)),
      f = e.vx * Math.cos(e.yaw) + e.vz * Math.sin(e.yaw),
      d = Math.atan2(u.x - e.x, e.z - u.z) - e.yaw,
      p = Math.atan2(Math.sin(d), Math.cos(d)),
      x = e.yaw - h.yaw,
      g = Wn((Math.cos(x) - 0.08) / 0.65, 0, 1),
      m = Wn((a - 0.56) / 1.77, 0, 1) * g,
      y = Wn(((p * 2.7 - 0.141 * f - 0.11 * e.yawRate) * (1 + 0.012 * a * a)) / 1.97, -1, 1),
      _ = Wn(1 - 0.52 * e.slip, 0.43, 1),
      M = Wn(1 - (Math.abs(p) - 0.18) / 0.285, 0, 1),
      b = (1 - Math.abs(o)) ** 2 * m * _ * M,
      S = Wn((y - o) * 0.84, -0.33, 0.33) * b * (c ? 1 : 0.38),
      v = Wn(o + S, -1, 1)
    if (s) return v
    let w = { ...r, steer: v }
    if (!c || !(r.throttle > 0.18) || a < 3.6 || m < 0.48) return w
    let A = gg[e.tires ?? 0]?.[e.surface] ?? 0.84,
      T = Wn(A * 5.26, 2.38, 6.32),
      R = 12.8
    for (let C = 0; C < 6; C++) {
      let N = C * 1.72,
        V = Math.floor((e.s + N) / n.step) % n.nodes.length,
        k = Math.abs(n.nodes[V].curve)
      R = Math.min(R, Math.sqrt(T / (0.012 + k) + N * 6.28))
    }
    let E = m * (0.2 + 0.8 * M),
      L = Wn((a - R + 0.19) * 0.891, 0, 1) * E
    return (
      (w.throttle = r.throttle * (1 - (e.hop === void 0 ? 0.98 : 0.25) * L)),
      (w.brake =
        e.hop !== void 0
          ? r.brake
          : Math.max(r.brake || 0, 0.253 * Wn((a - R - 0.58) * 0.79, 0, 1) * E * _)),
      w
    )
  }
  var Va = Math.PI * 2,
    Ba = (n, e, t) => Math.max(e, Math.min(t, n)),
    za = n => ((n = Ba(n, 0, 1)), n * n * (3 - 2 * n)),
    Ti = (n, e, t) => n + (e - n) * t,
    dr = (n, e) => n - e * Math.floor(n / e),
    yg = n => n - Va * Math.floor((n + Math.PI) / Va),
    bo = (n, e, t = 1) => za((e / 2 - Math.abs(n)) / t),
    v3 = [
      [
        [6, 30],
        [21, 31],
        [29, 21],
        [25, 11],
        [17, 5],
        [33, -8],
        [30, -24],
        [13, -28],
        [0, -22],
      ],
      [
        [10, 32],
        [31, 28],
        [35, 14],
        [19, 12],
        [13, 1],
        [27, -5],
        [40, -7],
        [36, -22],
        [18, -27],
        [1, -19],
      ],
      [
        [12, 29],
        [25, 33],
        [43, 24],
        [47, 11],
        [32, 5],
        [26, -4],
        [28, -20],
        [10, -26],
        [0, -17],
      ],
      [
        [7, 31],
        [21, 36],
        [29, 21],
        [24, 4],
        [33, -5],
        [47, -13],
        [42, -28],
        [23, -27],
        [8, -24],
        [0, -18],
      ],
      [
        [9, 28],
        [25, 25],
        [31, 35],
        [46, 31],
        [51, 19],
        [38, 6],
        [24, 3],
        [20, -9],
        [28, -22],
        [12, -29],
        [0, -19],
      ],
      [
        [7, 33],
        [26, 36],
        [34, 23],
        [20, 12],
        [13, 1],
        [22, -8],
        [36, -1],
        [49, -10],
        [43, -24],
        [20, -26],
        [0, -22],
      ],
      [
        [10, 29],
        [29, 33],
        [40, 20],
        [36, 10],
        [21, 6],
        [18, -6],
        [33, -11],
        [49, -5],
        [55, -19],
        [40, -30],
        [23, -25],
        [9, -31],
        [0, -18],
      ],
      [
        [4, 30],
        [19, 36],
        [32, 28],
        [29, 16],
        [42, 8],
        [55, 15],
        [63, 0],
        [49, -13],
        [34, -8],
        [27, -22],
        [13, -32],
        [0, -21],
      ],
      [
        [8, 29],
        [24, 31],
        [30, 13],
        [44, 11],
        [54, 25],
        [68, 16],
        [68, -2],
        [53, -10],
        [41, -5],
        [36, -21],
        [21, -29],
        [12, -15],
        [0, -18],
      ],
      [
        [10, 32],
        [27, 32],
        [37, 19],
        [26, 13],
        [16, 8],
        [19, -5],
        [35, -6],
        [50, 5],
        [64, -1],
        [62, -20],
        [48, -30],
        [31, -23],
        [14, -33],
        [0, -22],
      ],
    ],
    _g = [
      ['Sunshade Loop', 'sails', 0, 1, 1, 0, 0.45, '010210', 'S24 C51 f73', 2],
      ['Copper Canopy', 'park', 2, 0.87, 0.94, 2, 0.71, '181017', 'c19 s43 J77', 1],
      ['Glass Walk', 'glass', 1, 0.98, 1.02, -1, 0.34, '171078', 'F21 C48 s68', 2],
      ['Tern Pier', 'pier', 3, 0.97, 0.99, 4, 0.44, '202102', 'c19 f42 j64 S81', 2],
      ['Leaf Exchange', 'sails', 4, 0.94, 0.98, -2, 1.04, '070821', 'J24 C43 F59 s80', 2],
      ['Chime Court', 'park', 5, 0.97, 0.98, 4, 0.89, '817012', 's22 c43 J61 F85', 2],
      ['Wet Arcade', 'glass', 6, 0.95, 1.03, -4, 0.56, '711781', 'f19 J41 C67 S85', 2],
      ['Timber Slip', 'pier', 7, 0.98, 1.01, 2, 0.8, '202170', 'C21 S36 j55 F74', 2],
      ['North Terrace', 'park', 8, 1.02, 0.92, 3, 1.21, '180781', 'F18 S37 C53 f69 j85', 2],
      ['Orchard Run', 'sails', 9, 1, 1, 0, 1.48, '018271', 'J16 s31 f50 c71 S86', 2],
      ['Low Tide', 'beach', 2, 0.95, 1, -2, 0.54, '303323', 'c21 J43 f79', 1],
      ['Sand Ladders', 'pit', 0, 1.22, 1.05, 3, 1.31, '338343', 'S24 c47 j75', 2],
      ['Wreck Salvage', 'pier', 3, 1.03, 1.06, -3, 0.74, '232320', 'j16 F42 s66 C82', 2],
      ['Red Bluffs', 'cliff', 1, 1.22, 1.1, 4, 1.73, '038830', 'C24 f39 J62 S79', 2],
      ['Dune Pools', 'beach', 5, 1.1, 0.95, -3, 0.92, '373243', 'f22 J42 c56 S74', 2],
      ['Clay Cut', 'pit', 4, 1.04, 1.09, 2, 1.6, '438343', 'j19 S38 C59 F76', 2],
      ['Salt Steps', 'beach', 7, 0.95, 0.97, -4, 0.55, '328373', 'S24 c41 f56 J79', 2],
      ['Breaker Point', 'cliff', 6, 0.99, 1.06, 5, 1.96, '830238', 'C16 J29 f48 s66 C83', 2],
      ['Lime Quarry', 'pit', 9, 1.02, 1.09, -2, 1.97, '834438', 'f17 j36 S52 c69 J84', 2],
      ['Coast Watch', 'beach', 8, 1.06, 1.06, -3, 0.86, '323733', 'J18 C34 F48 s65 j81', 2],
      ['Pine Ford', 'forest', 1, 1.03, 0.96, -3, 0.98, '424847', 'F18 s41 c69', 1],
      ['Drip Garden', 'fern', 3, 1.07, 0.88, -1, 1.24, '747284', 'S17 c37 f63 J83', 2],
      ['Birch Lane', 'forest', 0, 1.13, 1.24, -3, 1.49, '848427', 'j20 F40 c59 s76', 2],
      ['Rill Crossing', 'fern', 4, 1.18, 0.86, 1, 0.76, '214774', 'f21 J40 S55 C77', 2],
      ['Slate Creek', 'cliff', 2, 1.21, 1.16, 4, 1.96, '480748', 'C25 j43 f57 S80', 2],
      ['Muddy Boots', 'forest', 6, 1.1, 0.92, 1, 1.42, '447244', 'J18 f34 c48 S70 J85', 2],
      ['Fern Circuit', 'fern', 5, 1.19, 1.09, -4, 1.01, '171424', 's23 C39 F56 j74', 2],
      ['Moss Tunnel', 'tunnel', 8, 0.96, 1.11, 4, 1.87, '480284', 'f16 J33 S52 C72 j86', 2],
      ['Cedar Rise', 'forest', 9, 1.13, 0.97, 2, 2.1, '424487', 'F18 c36 J54 s71 f87', 2],
      ['Floodplain', 'fern', 7, 1.07, 1.18, 4, 1.51, '747424', 'j22 C39 s54 F68 J83', 2],
      ['Snow Lanterns', 'lights', 0, 1.17, 0.97, 5, 0.64, '575185', 'C21 f47 s73', 1],
      ['Mirror Lake', 'ice', 1, 1.07, 1.25, -2, 0.3, '656655', 'f18 C43 J69', 2],
      ['Sleet Street', 'slush', 2, 1.09, 1.04, 1, 0.81, '757175', 'j19 S36 c57 F80', 2],
      ['Frost Hill', 'lights', 4, 0.95, 1.17, -4, 1.36, '515652', 's21 J39 f58 C78', 2],
      ['Ice Channel', 'ice', 3, 1.13, 1.17, 2, 0.46, '566256', 'J17 F34 c53 s77', 2],
      ['Grey Melt', 'slush', 7, 1.15, 0.88, 1, 0.98, '585766', 'C18 s37 j52 F72', 2],
      ['Polar Tram', 'lights', 6, 1.21, 1.14, -3, 1.63, '505615', 'f17 J31 s49 C66 f81', 2],
      ['Glacier Path', 'ice', 5, 1.08, 1.31, 1, 1.07, '565665', 'F19 c33 J48 s67 C81', 2],
      ['Snowdrift', 'slush', 8, 1.13, 0.96, 1, 1.3, '575657', 'J18 C36 f54 j72 S85', 2],
      ['Blue Summit', 'lights', 9, 1.04, 1.21, 4, 1.85, '565185', 's18 C32 J48 F64 j82', 2],
      ['Dock Crane', 'dock', 1, 1.26, 0.91, -4, 0.53, '078071', 'F22 S37 j64 c80', 1],
      ['Night Bazaar', 'market', 0, 1.35, 1.14, 1, 0.81, '171201', 's20 c37 J52 F73', 2],
      ['Lower Wharf', 'tunnel', 3, 1.33, 0.97, -4, 1.15, '781077', 'j22 F36 C55 s72', 2],
      ['Cargo Lines', 'dock', 2, 1.14, 1.34, -3, 0.9, '808171', 'S17 J35 c53 f69 S83', 2],
      ['Signal Hill', 'cliff', 6, 1.09, 1.27, 0, 2.09, '018807', 'c17 f34 J52 S69 c84', 2],
      ['Neon Canal', 'market', 5, 1.26, 1.17, 3, 0.69, '171270', 'J19 s35 F50 C67 j85', 2],
      ['Service Duct', 'tunnel', 4, 1.11, 1.27, 6, 1.74, '708701', 'F19 j38 C54 S73 f86', 2],
      ['Dry Freight', 'dock', 7, 1.09, 1.32, -5, 1.2, '017087', 's17 C32 F51 J69 s85', 2],
      ['Lantern Port', 'market', 9, 1.23, 1.05, -3, 1.42, '121707', 'j18 F35 C51 s67 J83', 2],
      ['Ember Crown', 'cliff', 8, 1.16, 1.31, -5, 2.14, '078127', 'F15 s29 J43 C58 f73 j87', 3],
    ],
    y3 = { s: 'steps', f: 'fork', c: 'cut', j: 'jump' },
    _3 = [0, 0.0019, 0.0026, 0.01, 0.013, 0.008, 0.0015, 6e-4, 0.005],
    M3 = [
      [7, 1, 7],
      [3, 4, 7],
      [4, 7, 4],
      [5, 6, 7],
      [7, 8, 7],
    ]
  function b3(n, e) {
    let [, , t, i, s, r] = n,
      o = [
        [0, 10],
        [0, 0],
        [0, -12],
        [0, -21],
        ...v3[t].map(([x, g], m, y) => {
          let _ = (m + 1) / (y.length + 1)
          return [
            i *
              (x +
                r * Math.sin(_ * Va) * 0.8 +
                1.35 * Math.sin(1.11 * m + e) * Math.sin(_ * Math.PI)),
            s * (-g + r * Math.sin(_ * Va * 1.5) * 0.49),
          ]
        }),
      ],
      a = [],
      c = 0,
      l
    for (let x = 0; x < o.length; x++) {
      let [g, m, y, _] = [0, 1, 2, 3].map(M => o[(x + M) % o.length])
      for (let M = 0; M < 80; M++) {
        let b = M / 80,
          S = 1 - b,
          v = R =>
            (g[R] * S * S * S +
              m[R] * (4 - 6 * b * b + 3 * b * b * b) +
              y[R] * (4 - 6 * S * S + 3 * S * S * S) +
              _[R] * b * b * b) /
            6,
          w = v(0),
          A = v(1) + 1 / 3
        l && (c += Math.hypot(w - l.x, A - l.z))
        let T = { x: w, z: A, s: c }
        ;(a.push(T), (l = T))
      }
    }
    ;((c += Math.hypot(l.x, l.z)), a.push({ ...a[0], s: c }))
    let h = Math.ceil(c / 0.215),
      u = c / h,
      f = 1,
      d = Array.from({ length: h }, (x, g) => {
        let m = g * u
        for (; a[f].s < m;) f++
        let y = a[f - 1],
          _ = a[f],
          M = (m - y.s) / (_.s - y.s)
        return { s: m, x: Ti(y.x, _.x, M), z: Ti(y.z, _.z, M) }
      }),
      p = x => d[dr(x, h)]
    for (let x = 0; x < h; x++) {
      let g = p(x - 1),
        m = p(x + 1)
      d[x].yaw = Math.atan2(m.x - g.x, g.z - m.z)
    }
    for (let x = 0; x < h; x++) d[x].curve = yg(p(x + 2).yaw - p(x - 2).yaw) / (4 * u)
    return { length: c, step: u, nodes: d }
  }
  var S3 = [
      49, 24, 56, 54, 55, 63, 71, 66, 65, 76, 27, 63, 61, 69, 76, 70, 66, 72, 92, 79, 35, 61, 63,
      69, 67, 85, 78, 80, 90, 83, 30, 83, 56, 66, 74, 79, 91, 95, 85, 96, 32, 56, 61, 62, 78, 75,
      71, 73, 87, 118,
    ],
    hi = _g
      .map((n, e) => {
        let [t, i] = n,
          s = n[9]
        return RoverPack.entry(e, {
          id: e,
          region: Math.floor(e / 10),
          name: t,
          theme: i,
          laps: s,
          par: S3[e],
        })
      })
      .concat(RoverPack.WINTER, RoverPack.extraCourses)
  function w3(n, e, t) {
    let { length: i, nodes: s, step: r } = e,
      o = n[8].split(' ').map(a => {
        let c = a[0].toLowerCase(),
          l = a[0] === c ? -1 : 1,
          h = Number(a.slice(1)) * 0.01 * i,
          u = y3[c]
        if (u === 'cut') {
          let g = Math.round(h / r),
            m = 0
          for (let y = g - 22; y <= g + 22; y++) {
            let _ = Math.abs(s[y].curve) * (1 - Math.abs(y - g) / 42)
            _ > m && ((h = s[y].s), (m = _))
          }
        }
        let f = (u === 'cut' && Math.sign(s[Math.round(h / r)].curve)) || l,
          d = { fork: 13.6, steps: 6.7, jump: 4.7, cut: 13.4 }[u],
          p = { fork: 0.71, steps: 2.55, jump: 2.2, cut: 1.75 }[u],
          x = u === 'fork' ? 0 : f * (u === 'cut' ? 3.09 : u === 'steps' ? 1.34 : 1.29)
        return { type: u, s: h, d: x, length: d, width: p, side: f }
      })
    return (
      (t.theme === 'tunnel' || t.theme === 'glass') &&
        o.push({
          type: 'tunnel',
          s: i * 0.327,
          d: 0,
          length: t.theme === 'tunnel' ? 16 : 10,
          width: 8,
          side: 0,
        }),
      o
    )
  }
  function T3(n, e) {
    let RUTS = T3.old ? 0.016 : 0,
      t = b3(e, n.id),
      { nodes: i, length: s, step: r } = t,
      o = w3(e, t, n),
      { id: a, region: c } = n,
      l = e[6],
      h = e[7].split('').map(Number),
      u = n.theme,
      f = i.length,
      d = c === 1 || c === 2,
      p = Math.sin(a * 0.563),
      x = o.filter(_ => _.type !== 'tunnel')
    for (let _ of i) {
      let M = _.s,
        b = (Va * M) / s,
        S = za((Math.min(M, s - M) - 4) / 8),
        v =
          0.35 * (1 - Math.cos(b)) +
          0.21 * (Math.sin(b * 2 + a * 0.563) - p) +
          0.11 * Math.sin(b * 4)
      _.floor = l * v * S
      let w = x.find(R => Math.abs(M - R.s) < R.length * 0.5),
        A = 3.12 - 0.062 * (a % 10) + 0.17 * Math.sin(b * 3) + 0.18 * Math.cos(4 * b + a)
      ;(w &&
        (w.type === 'cut' || w.type === 'fork') &&
        (A += (w.type === 'cut' ? 1.17 : 0.66) * bo(M - w.s, w.length, 3.8)),
        (_.width = Math.min(Ti(3.28, A, S), 0.827 / Math.max(0.01, Math.abs(_.curve)))),
        (_.slope = S * (Ba(-_.curve * 0.48, -0.065, 0.065) + 0.012 * Math.sin(4 * b + a))),
        (_.surf = h[Math.floor(dr(M / s + 0.057, 1) * h.length)]),
        (_.feature = w),
        (_.alternate = -1))
      for (let R = 0; R < 3; R++) {
        let E = M - s * (0.104 + R * 0.316 + 0.026 * Math.sin(R * 21 + a))
        Math.abs(E) > 4.4 ||
          ((_.offset = (R + a) % 2 ? 1.06 : -1.06),
          (_.radius = 0.79 + 0.35 * Math.cos(E * 0.94 + a) * 0.33),
          (_.patchWeight = bo(E, 8.8, 2.3)),
          (_.alternate = M3[c][R]),
          _.alternate === _.surf &&
            (_.alternate = [7, 3, 7, 6, 7][c] === _.surf ? [1, 7, 4, 5, 0][c] : [7, 3, 7, 6, 7][c]))
      }
    }
    for (let _ = 0; _ < 3; _++) {
      let M = i.map(b => b.slope)
      for (let b = 0; b < f; b++) {
        let S = i[b]
        S.slope = (M[dr(b - 3, f)] + M[dr(b + 3, f)] + M[b] * 2) * 0.25
        for (let v of [-1, 1]) S.width = Math.min(S.width, i[dr(b + v, f)].width + 0.17 * r)
      }
      for (let b = f - 1; b >= 0; b--)
        i[b].width = Math.min(i[b].width, i[(b + 1) % f].width + 0.17 * r)
    }
    for (let _ of x) _.type === 'cut' && (_.d = _.side * (i[Math.round(_.s / r)].width - 0.83))
    function g(_, M) {
      let b = _.surf
      _.alternate >= 0 && Math.abs(M - _.offset) < _.radius * _.patchWeight && (b = _.alternate)
      let S = _.floor + _.slope * M,
        v = _.feature
      if (v) {
        let T = _.s - v.s,
          R = T + v.length * 0.5,
          E = bo(M - v.d, v.width, 0.26)
        if (v.type === 'steps') {
          let L = Ba(R / 2.5, 0, 1),
            C = 1 - za((R - 3.1) / 3.6),
            N = Math.floor(4 * L + 0.3) * 0.25
          ;((S += 0.233 * Ti(L, N, E) * C), (b = E > 0.5 ? 8 : b))
        } else if (v.type === 'jump') {
          let L = Ba(R / 2.47, 0, 1),
            C = 1 - za((R - 2.47) / 0.32)
          ;((S += (0.065 * L + 0.275 * L * L) * C * E), E > 0.5 && (b = d ? 8 : 2))
        } else if (v.type === 'fork') {
          let L = bo(T, v.length, 3.35),
            C = bo(M, v.width * L, 0.273)
          ;((S += L * (0.137 * C + 0.108 * za(M * v.side))),
            C > 0.18 ? (b = 8) : M * v.side > 0 && L > 0.27 && (b = c === 3 ? 6 : d ? 2 : 1))
        } else
          v.type === 'cut' &&
            E > 0.1 &&
            ((b = c === 1 ? 3 : c === 3 ? 5 : c === 2 ? 4 : 8),
            (S += 0.041 * E * bo(T, v.length, 2.3)))
      }
      let w = _.s,
        A = _3[b]
      if (
        A &&
        ((S +=
          A *
          (Math.sin(7.23 * w + 1.3 * M) * 0.51 +
            Math.sin(16.78 * w - 4 * M) * 0.35 +
            Math.cos(5.5 * w + 5.721 * M) * 0.48)),
        b === 5 || b === 4)
      ) {
        let T = M + 0.141 * Math.sin(0.52 * w + a)
        S += 0.037 * Math.min(1, Math.abs(T) * 0.4) - RUTS * Math.cos(T * 13.37)
      }
      return { y: S, surface: b }
    }
    for (let _ = 0; _ < f; _++) {
      let M = i[_],
        b = g(M, 0)
      ;((M.y = b.y), (M.surface = b.surface), (M.bank = (g(M, 0.04).y - g(M, -0.04).y) / 0.08))
    }
    for (let _ = 0; _ < f; _++) i[_].grade = (i[(_ + 1) % f].y - i[dr(_ - 1, f)].y) / (2 * r)
    function m(_, M = 0) {
      _ = dr(_, s)
      let b = Math.min(f - 1, Math.floor(_ / r)),
        S = i[b],
        v = i[(b + 1) % f],
        w = Ba((_ - S.s) / r, 0, 1),
        A = S.yaw + yg(v.yaw - S.yaw) * w,
        T = M === 0 ? S : g(S, M),
        R = M === 0 ? v : g(v, M)
      return {
        x: Ti(S.x, v.x, w) + Math.cos(A) * M,
        y: Ti(T.y, R.y, w),
        z: Ti(S.z, v.z, w) + Math.sin(A) * M,
        yaw: A,
        s: _,
        bank:
          M === 0
            ? Ti(S.bank, v.bank, w)
            : (g(w < 0.5 ? S : v, M + 0.04).y - g(w < 0.5 ? S : v, M - 0.04).y) / 0.08,
        grade: M === 0 ? Ti(S.grade, v.grade, w) : (R.y - T.y) / r,
        width: Ti(S.width, v.width, w),
        surface: w < 0.5 ? T.surface : R.surface,
        curve: Ti(S.curve, v.curve, w),
      }
    }
    let y = x
      .filter(_ => _.type === 'fork' || (_.type === 'jump' && a % 3 === 2))
      .slice(0, 2)
      .map(_ => ({
        s: _.s - (_.type === 'jump' ? 4.1 : 1.6),
        d: _.side * Math.min(1.53, m(_.s).width * 0.52),
        width: 0.98,
        length: 1.52,
      }))
    return { ...n, ...t, features: o, boosts: y, sample: m }
  }
  function So(n) {
    if (n === RoverPack.WINTER.id) return RoverPack.winter()
    if (!Number.isInteger(n) || !hi[n]) throw RangeError('Choose a circuit from 0 to 49.')
    if (!T3.old && RoverPack.known(n)) return RoverPack.circuit(n)
    return T3(hi[n], _g[n])
  }
  var fs = ['07', '22', '31', '68', '12', '54', '16', '93'],
    Th = ['Signal', 'Redline', 'Checkmate', 'Contour', 'Kingfisher', 'Sunset', 'Pine', 'Ember'],
    Eh = ['#e7ff00', '#f43829', '#4079ff', '#a5d942', '#1ec5db', '#af62df', '#ff8a2c', '#cd8347'],
    Hf = [
      'Garden Quay',
      'Sandbar',
      'Fern Hollow',
      'Blue Hour',
      'Port Ember',
      RoverPack.WINTER.island,
      'Grand Prix',
      'High Pass',
    ],
    Gf = ['Asphalt', 'Brick', 'Timber', 'Sand', 'Mud', 'Snow', 'Ice', 'Wet pavement', 'Stone'],
    Wf = ['Rookie', 'Sport', 'Pro'],
    E3 = ['Road', 'Mud', 'Studs', 'Tracks'],
    Us = {
      tires: {
        name: 'Tires',
        choices: E3,
        prices: [0, 140, 170, 290],
        text: [
          'Low rolling resistance on dry asphalt.',
          'Deep lugs grip clay and churn through sand.',
          'Metal studs bite into ice. Less grip on a dry road.',
          'Spread the load over soft snow and dunes. Lower top speed.',
        ],
      },
      motor: {
        name: 'Drive',
        choices: ['Stock', 'Torque', 'Sprint'],
        prices: [0, 220, 250],
        text: [
          'Balanced gearing for mixed roads.',
          'More pull up a climb. Higher current draw.',
          'Longer gears reward a clean exit from a bend.',
        ],
      },
      battery: {
        name: 'Battery',
        choices: ['Light', 'Touring', 'Endurance'],
        prices: [0, 110, 210],
        text: [
          'Lightest on quick laps.',
          'A little more weight for a longer run.',
          'Reserve power for the longest races.',
        ],
      },
      wing: {
        name: 'Spoiler',
        choices: ['Smooth lid', 'Low wing'],
        prices: [0, 105],
        text: [
          'Save weight on a stop-start course.',
          'A small rear load at speed, with some extra drag.',
        ],
      },
      guard: {
        name: 'Protection',
        choices: ['Stock bumper', 'Skid plate'],
        prices: [0, 160],
        text: [
          'Save weight on clean runs.',
          'Reinforcement softens a hard strike on the cargo hatch.',
        ],
      },
    },
    wh = () => ({
      skin: 0,
      tires: 0,
      motor: 0,
      battery: 0,
      guard: !1,
      wing: !1,
      gear: 0.5,
      springs: 0.5,
      bias: 0.5,
    }),
    A3 = () => ({
      motors: 0.68,
      road: 0.82,
      world: 0.56,
      effects: 0.84,
      headphones: !0,
      muted: !1,
      quality: -1,
      assist: 0,
      shake: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
      reduced: !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
      touch: !!navigator.maxTouchPoints || !!globalThis.matchMedia?.('(pointer:coarse)').matches,
      camera: 0,
    }),
    Sg = 'rover-rally.garage.1'
  var Rg = ['skin', 'tires', 'wing', 'guard', 'motor', 'battery', 'gear', 'springs', 'bias'],
    Ag = n => Math.round(Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0)) * 1023)
  function Ga(n) {
    return n
      ? ((1023 +
          Math.round(Math.max(-1, Math.min(1, Number.isFinite(n.steer) ? n.steer : 0)) * 1023)) |
          (Ag(n.throttle) << 11) |
          ((n.turbo && !(n.brake > 0.03) ? 1 : Ag(n.brake) === 1 ? 0 : Ag(n.brake)) << 21) |
          (n.recover ? 2147483648 : 0)) >>>
          0
      : 1023
  }
  function Wa(n, e = {}) {
    return n === 4294967295
      ? null
      : ((e.steer = ((n & 2047) - 1023) / 1023),
        (e.throttle = ((n >>> 11) & 1023) / 1023),
        (e.turbo = ((n >>> 21) & 1023) === 1),
        (e.brake = e.turbo ? 0 : ((n >>> 21) & 1023) / 1023),
        (e.recover = !!(n >>> 31)),
        e)
  }
  function pr(n, e, t, i, s = 4) {
    for (let r = 0; r < n.cars.length; r++) e[r] = Wa(t[i + r], e[r] ?? void 0)
    for (let r = 0; r < s; r++) n.step(e)
  }
  function C3(n, e, t, i = 0) {
    let s = new DataView(new ArrayBuffer(9 + i))
    return (s.setUint8(0, n), s.setUint32(1, e, !0), s.setUint32(5, t, !0), s)
  }
  function Cg(n, e) {
    return C3(4, n, e).buffer
  }
  function Pg(n) {
    return new DataView(n.buffer, n.byteOffset, n.byteLength).getUint32(8, !0)
  }
  var wo = (n, e, t) => n + (e - n) * t,
    P3 = (n, e, t) => Math.max(e, Math.min(t, n)),
    qf = (n, e, t) => n + Math.atan2(Math.sin(e - n), Math.cos(e - n)) * t,
    I3 = [
      'x',
      'y',
      'z',
      'vx',
      'vy',
      'vz',
      'pitch',
      'roll',
      'yawRate',
      'pitchRate',
      'rollRate',
      'speed',
      'steer',
      'brake',
      'throttle',
      'd',
      'progress',
      'slip',
      'boost',
      'bump',
      'lidAngle',
      'lidRate',
      'drive',
      'charge',
      'mastX',
      'mastZ',
    ],
    L3 = [
      'travel',
      'omega',
      'load',
      'slip',
      'mud',
      'snow',
      'archMud',
      'archSnow',
      'wet',
      'shed',
      'contactY',
      'bank',
      'grade',
      'turn',
    ]
  function D3(n) {
    return {
      ...n,
      wheels: n.wheels.map(e => ({ ...e })),
      mast: n.mast.map(e => ({ ...e })),
      cargo: n.cargo && { ...n.cargo },
    }
  }
  function ps(n) {
    return { cars: n.cars.map(D3), tick: n.tick }
  }
  function Fs(n, e) {
    if (e.readFrame) return e.readFrame(n)
    for (let t in e) t !== 'wheels' && t !== 'mast' && t !== 'cargo' && (n[t] = e[t])
    for (let t = 0; t < e.wheels.length; t++) Object.assign((n.wheels[t] ??= {}), e.wheels[t])
    for (let t = 0; t < 5; t++) Object.assign(n.mast[t], e.mast[t])
    n.cargo = e.cargo ? Object.assign(n.cargo ?? {}, e.cargo) : null
  }
  function Xf(n, e, t, i, s) {
    if (t.mixFrame && i > 0 && i < 1 && e.qw !== void 0)
      return t.mixFrame(n, e, i, s, RP.between, I3, qf)
    if ((Fs(n, i < 1 ? e : t), i === 0 || i === 1)) return
    for (let o of I3) n[o] = wo(e[o], t[o], i)
    n.yaw = qf(e.yaw, t.yaw, i)
    let r = t.s - e.s
    n.s = (s + e.s + (r - Math.round(r / s) * s) * i) % s
    RP.between(n, e, t, i)
    for (let o = 0; o < e.wheels.length; o++) {
      let a = e.wheels[o],
        c = t.wheels[o],
        l = n.wheels[o]
      for (let h of L3) l[h] = wo(a[h], c[h], i)
      l.spin = qf(a.spin, c.spin, i)
    }
    for (let o = 0; o < 5; o++) {
      let a = e.mast[o],
        c = t.mast[o],
        l = n.mast[o]
      ;((l.x = wo(a.x, c.x, i)), (l.y = wo(a.y, c.y, i)), (l.z = wo(a.z, c.z, i)))
    }
    if (n.cargo && t.cargo && e.cargo) {
      for (let o of ['x', 'y', 'z']) n.cargo[o] = wo(e.cargo[o], t.cargo[o], i)
      for (let o of ['yaw', 'pitch', 'roll']) n.cargo[o] = qf(e.cargo[o], t.cargo[o], i)
    }
  }
  function Ig(n, e, t, i, s, r, o, a = 0) {
    let c = Ns(n, e, t),
      l = ps(c),
      h = ps(c),
      u = [],
      f = c.cars.length,
      d = s * 4,
      p = new Map(r)
    p.set(0, c.save())
    let x = o.find(_ => _.index === a && _.finished) || o.find(_ => _.finished),
      g = x ? x.finished * 120 : d,
      m = -1
    function y(_) {
      _ = P3(Number.isFinite(_) ? _ : 0, 0, d)
      let M = Math.floor(_),
        b = _ - M,
        S = m === M && c.tick === M + 1
      if (!S) {
        if (M < c.tick || M - c.tick > 480) {
          let v = 0
          for (let w of p.keys()) w <= M && w > v && (v = w)
          c.load(p.get(v))
        }
        for (; c.tick < M;) {
          let v = Math.floor(c.tick / 4),
            w = Math.min(4 - (c.tick % 4), M - c.tick)
          ;(pr(c, u, i, v * f, w), c.tick % 480 === 0 && !p.has(c.tick) && p.set(c.tick, c.save()))
        }
        if (b > 0) {
          m = M
          for (let v = 0; v < f; v++) Fs(h.cars[v], c.cars[v])
          pr(c, u, i, Math.floor(M / 4) * f, 1)
        }
      }
      for (let v = 0; v < f; v++)
        S || b > 0 ? Xf(l.cars[v], h.cars[v], c.cars[v], b, e.length) : Fs(l.cars[v], c.cars[v])
      return ((l.tick = _), l)
    }
    return {
      tick: d,
      photoStart: Math.max(0, Math.floor(g) - 228),
      photoEnd: Math.min(d, Math.ceil(g) + 119),
      seek: y,
    }
  }
  return {
    Ns,
    So,
    hi,
    Sh,
    Us,
    wh,
    vg,
    Ga,
    Wa,
    pr,
    ps,
    Fs,
    Xf,
    Ig,
    Rg,
    classic: id => {
      T3.old = true
      try {
        return So(id)
      } finally {
        T3.old = false
      }
    },
  }
}
