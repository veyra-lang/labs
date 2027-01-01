// The gate over the start line: one design per island, seen from far away. It
// carries the name of the circuit, a board of light dots and five start lamps.
// The board tells what comes next: the start, the next lap, the finish.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const lampsLit = left => clamp(Math.ceil((4 - left) * 1.67), 0, 5)
const FINAL = 9
const FINISH = 10
const ROWS = FINISH + 1

// The starting line can be twenty metres in front of the back row. Keep
// the circuit name until the driver is actually returning to the gantry.
export function boardRow(race, car, length) {
  if ((race?.countdown ?? 0) > 0) return 1
  if (!race?.laps || !car) return 0
  if (car.finished) return FINISH
  const lap = Math.max(0, car.lap ?? 0)
  if (!lap && ((race.countdown ?? 0) > -3 || (car.progress ?? 0) < length * 0.5)) return 0
  const next = lap + 2
  return next > race.laps ? FINISH : next === race.laps ? FINAL : next < FINAL ? next : 0
}

/** Places where the rovers stand before the start: metres before the line and d. */
const GRID = [
  [0.48, -0.67],
  [0.66, 0.67],
  [1.76, -0.67],
  [1.94, 0.67],
  [3.04, -0.67],
  [3.22, 0.67],
]

/** Nothing else may stand where the posts of the gate and the boards are. */
export function reserve(n, spots) {
  const { clear, track } = n
  const list = [...spots]
  for (const side of [-1, 1]) {
    const p = track.sample(0, side * (track.sample(0).width + 1))
    list.push([p.x, p.z, 1.7])
  }
  n.clear = (p, room) => {
    for (const [x, z, r] of list)
      if (Math.hypot(p.x - x, p.z - z) < r + (room ?? 0.15) * 0.5) return false
    return clear(p, room)
  }
}

/** Tools in the frame of the start line: u to the right, v up, w towards the start grid. */
function tools(n, W) {
  const p = n.track.sample(0)
  const main = n.batch('structure', p)
  const at = (u, v, w = 0) => W.turn(p, u, v, -w)
  /** Height of the ground beside the road, measured from the road. */
  const ground = u => {
    const q = at(u, 0)
    return clamp(Math.max(n.height(q.x, q.z), n.seaLevel - 1.6) - p.y, -4, 0.4)
  }
  return {
    n,
    W,
    p,
    at,
    ground,
    main,
    edge: p.width,
    lit: n.batch('light', p),
    detail: n.batch('detail', p),
    box: (u, v, w, a, b, c, colour, kind = 16, out = main) =>
      out.box(at(u, v, w), a, b, c, p.yaw, colour, kind),
    beam: (a, b, w, h, colour, kind = 16, out = main) =>
      out.beam(at(...a), at(...b), w, h, colour, kind),
    rod: (a, b, r, colour, kind = 16, end = r, sides = 8, out = main) =>
      out.rod(at(...a), at(...b), r, colour, kind, end, sides),
  }
}

/** Garden Quay: two leaning white masts with an orange sail between them. */
function garden(k) {
  const { edge, main, at, W } = k
  const u = edge + 0.95
  const top = 5.7
  for (const q of [-1, 1]) {
    const low = k.ground(q * u)
    k.box(q * u, (low + 0.3) / 2 - 0.2, 0, 0.9, 0.7 - low, 0.9, 0xd9d4c8, 9)
    k.rod([q * u, 0.2, 0], [q * (u + 0.75), top, 0], 0.13, 0xf3f0e8, 10, 0.06, 12)
    for (const w of [-1, 1])
      k.rod([q * (u + 0.7), top - 0.2, 0], [q * (u + 0.25), 0.2, w * 1.5], 0.016, 0x4a5258, 10)
    k.box(q * (u + 0.25), 0.1, 1.5, 0.24, 0.5, 0.24, 0xd9d4c8, 9)
    k.box(q * (u + 0.25), 0.1, -1.5, 0.24, 0.5, 0.24, 0xd9d4c8, 9)
  }
  // The sail: a saddle. Its lower edge is over the board, two corners pull up.
  const reach = u + 0.62
  for (const back of [0, 1])
    main.grid(18, 6, (a, b) => {
      const x = (a * 2 - 1) * reach
      const side = x / reach
      const low = 3.95 + 0.55 * side * side
      const high = top - 0.25 - 0.75 * (1 - side * side)
      const y = low + (high - low) * b
      const w = 0.34 * Math.sin(b * Math.PI) * (1 - side * side * 0.8) + 0.18 * side * (b - 0.5)
      const colour = W.tone(back ? 0xc9581f : 0xf07a2c, 0.86 + 0.2 * b)
      return main.vertex(at(back ? x : -x, y, w - 0.01 * back), colour, 14, x * 0.5, y * 0.5)
    })
  k.beam([-u, 3.52, -0.03], [u, 3.52, -0.03], 0.1, 0.1, 0xf3f0e8, 10)
  return { v: 3.02, w: 0.06, name: 4.32, nameW: 0.5, paper: 0xf07a2c, ink: 0xfff8ea }
}

/** Sandbar: trunks from the sea, tied with rope, with a row of flags. */
function beach(k) {
  const { edge, W } = k
  const u = edge + 0.9
  const WOOD = [0xc7ad8a, 0xb89a75, 0xd2bb9a]
  for (const q of [-1, 1]) {
    const low = k.ground(q * u) - 0.6
    k.rod([q * u, low, 0.35], [q * (u - 0.12), 4.5, 0], 0.17, WOOD[0], 11, 0.12, 9)
    k.rod([q * (u + 0.1), low, -0.55], [q * (u - 0.1), 4.25, 0.02], 0.13, WOOD[1], 11, 0.1, 9)
    k.rod([q * (u + 0.75), low, 0.1], [q * (u - 0.3), 3.3, 0], 0.1, WOOD[2], 11, 0.07, 8)
    for (let r = 0; r < 5; r++)
      k.rod(
        [q * (u - 0.1), 3.78 + r * 0.05, 0],
        [q * (u - 0.1), 3.82 + r * 0.05, 0],
        0.22,
        0xe9dcc0,
        14,
      )
    // Floats and a life ring on the trunk.
    W.ring(k.n, k.at(q * (u - 0.02), 1.55, 0.52), k.p.yaw, 0.27)
    for (const [y, c] of [
      [2.7, 0xe4572e],
      [2.42, 0xf4efe2],
      [2.16, 0x2f9c95],
    ])
      k.rod([q * (u + 0.05), y - 0.1, 0.42], [q * (u + 0.05), y + 0.1, 0.42], 0.1, c, 16, 0.075, 10)
  }
  k.rod([-u - 0.7, 3.86, 0], [u + 0.62, 4.02, 0], 0.15, WOOD[1], 11, 0.12, 9)
  k.rod([-u - 0.4, 4.36, 0], [u + 0.8, 4.28, 0], 0.09, WOOD[2], 11, 0.07, 8)
  // Boards for the name.
  for (let q = 0; q < 2; q++)
    k.beam(
      [-1.62, 4.02 + q * 0.29, 0.17],
      [1.6 + q * 0.09, 4.03 + q * 0.28, 0.17],
      0.05,
      0.27,
      q ? 0x3f9d98 : 0x378c8c,
      19,
    )
  const flags = [0xe4572e, 0xf6e7c1, 0x2f9c95, 0xf2b23c]
  for (let q = 0; q < 12; q++) {
    const a = (q + 0.5) / 12
    const x = (a * 2 - 1) * (u + 0.1)
    const y = 4.86 - 0.36 * 4 * a * (1 - a)
    const { main, at } = k
    const c = flags[q % 4]
    main.tri(at(x - 0.13, y, 0), at(x + 0.13, y, 0), at(x, y - 0.32, 0.05), c, 14)
    main.tri(at(x + 0.13, y, -0.004), at(x - 0.13, y, -0.004), at(x, y - 0.32, 0.046), c, 14)
  }
  for (const q of [-1, 1])
    k.rod([q * (u + 0.1), 4.2, 0], [q * (u + 0.1), 4.95, 0], 0.045, WOOD[0], 11, 0.03, 7)
  return { v: 3.28, w: 0.17, name: 4.17, nameW: 0.21, paper: 0x3c9691, ink: 0xfff6e2 }
}

/** Fern Hollow: a gate of round timber with a roof of shingles and ferns. */
function forest(k) {
  const { edge, main, at } = k
  const u = edge + 0.92
  for (const q of [-1, 1]) {
    const low = k.ground(q * u) - 0.5
    k.box(q * u, low / 2 + 0.05, 0, 0.72, 0.5 - low, 1.3, 0x7f8078, 12)
    for (const w of [-0.42, 0.42]) {
      k.rod([q * u, 0.2, w], [q * u, 4.1, w], 0.15, 0x8b6644, 11, 0.13, 10)
      k.rod([q * u, 2.7, w], [q * (u - 0.95), 3.72, w], 0.085, 0x8b6644, 11, 0.085, 8)
    }
    for (const y of [1.2, 2.5])
      k.rod([q * u, y, -0.55], [q * u, y, 0.55], 0.08, 0x9a7450, 11, 0.08, 8)
  }
  for (const w of [-0.42, 0.42])
    k.rod([-u - 0.5, 3.78, w], [u + 0.5, 3.78, w], 0.15, 0x8b6644, 11, 0.15, 10)
  // The roof: rows of shingles and moss along the ridge.
  const rows = 5
  for (const side of [-1, 1])
    for (let r = 0; r < rows; r++) {
      const a = r / rows
      const b = (r + 1.12) / rows
      const y = t => 4.96 - t * 0.86
      const w = t => side * t * 1.02
      k.beam(
        [-u - 0.72, (y(a) + y(b)) / 2, (w(a) + w(b)) / 2],
        [u + 0.72, (y(a) + y(b)) / 2, (w(a) + w(b)) / 2],
        0.24,
        0.05 + 0.02 * (r % 2),
        [0x6f5a44, 0x7c6650, 0x665340][r % 3],
        19,
      )
      if (r < 2)
        k.beam(
          [-u + r * 1.4, y(a) + 0.03, w(a) * 1.05],
          [u - 1 - r, y(a) + 0.03, w(a) * 1.05],
          0.2,
          0.05,
          0x5f7f38,
          13,
        )
    }
  for (const q of [-1, 1]) {
    const x = q * (u + 0.68)
    main.tri(at(x, 4.93, 0), at(x, 4.08, 1), at(x, 4.08, -1), 0x8b6644, 19)
    main.tri(at(x, 4.93, 0), at(x, 4.08, -1), at(x, 4.08, 1), 0x8b6644, 19)
    // A lantern under each corner of the roof.
    const c = q * (u - 0.98)
    k.rod([c, 3.62, 0.42], [c, 3.4, 0.42], 0.012, 0x2c3238, 10)
    k.box(c, 3.38, 0.42, 0.24, 0.04, 0.24, 0x2c3238, 10)
    k.box(c, 3.22, 0.42, 0.17, 0.28, 0.17, k.W.tone(0xffc27a, 2.4), 16, k.lit)
    k.box(c, 3.06, 0.42, 0.21, 0.04, 0.21, 0x2c3238, 10)
    k.n.spark(at(c, 3.22, 0.42), 0xffb45c, 1, 0.3)
  }
  k.box(0, 4.34, 1.02, 3.5, 0.6, 0.07, 0xb98a55, 19)
  return { v: 3.12, w: 0.62, name: 4.34, nameW: 1.07, paper: 0xb98a55, ink: 0x3b2413 }
}

/** Blue Hour: a wide arch of ice-blue steel with rows of bulbs, snow on top. */
function snow(k) {
  const { edge, at, W, lit, n } = k
  const u = edge + 0.95
  const arc = (t, r = 0) => {
    const a = Math.PI * (1 - t)
    return [Math.cos(a) * (u + r), 1.7 + Math.sin(a) * (2.75 + r), 0]
  }
  for (const q of [-1, 1]) {
    const low = k.ground(q * u) - 0.4
    k.box(q * u, low / 2 + 0.1, 0, 0.8, 0.6 - low, 0.95, 0x8d9299, 12)
    k.box(q * u, 0.43, 0, 0.86, 0.12, 1, 0xffffff, 5)
    for (const w of [-0.24, 0.24])
      k.rod([q * u, 0.3, w], [q * u, 1.7, w], 0.055, 0x3d5876, 10, 0.055, 8)
  }
  const parts = 22
  for (let q = 0; q < parts; q++) {
    const [a, b] = [arc(q / parts), arc((q + 1) / parts)]
    const [c, d] = [arc(q / parts, 0.34), arc((q + 1) / parts, 0.34)]
    for (const w of [-0.24, 0.24]) {
      k.rod([a[0], a[1], w], [b[0], b[1], w], 0.055, 0x3d5876, 10, 0.055, 7)
      k.rod([a[0], a[1], w], [d[0], d[1], 0], 0.024, 0x4d6c8d, 10, 0.024, 5)
    }
    k.rod([c[0], c[1], 0], [d[0], d[1], 0], 0.055, 0x3d5876, 10, 0.055, 7)
    const flat = Math.sin((Math.PI * (q + 0.5)) / parts)
    if (flat > 0.35)
      k.rod(
        [c[0], c[1] + 0.07, 0],
        [d[0], d[1] + 0.07, 0],
        0.06 + 0.1 * flat,
        0xffffff,
        5,
        0.06 + 0.1 * flat,
        8,
      )
    for (let e = 0; e < 2; e++) {
      const p = arc((q + 0.25 + e * 0.5) / parts, -0.02)
      const c2 = at(p[0], p[1], 0.31)
      lit.box(c2, 0.07, 0.07, 0.07, 0, W.tone(0xffd9a0, 3), 16)
      if (e) n.spark(c2, 0xffc27a, 0.34, 0.34)
    }
  }
  k.beam([-1.75, 3.86, 0], [1.75, 3.86, 0], 0.09, 0.09, 0x3d5876, 10)
  k.box(0, 4.86, 0.1, 2.7, 0.5, 0.06, 0x24384f, 10)
  k.box(0, 5.14, 0.08, 2.8, 0.1, 0.18, 0xffffff, 5)
  return { v: 3.4, w: 0.14, name: 4.86, nameW: 0.14, paper: 0x24384f, ink: 0xeaf4ff, small: 0.82 }
}

/** Port Ember: a container on two steel towers. */
function port(k) {
  const { edge, n, W, p } = k
  const u = edge + 0.72
  const STEEL = 0xe0a020
  for (const q of [-1, 1]) {
    const low = k.ground(q * u) - 0.5
    for (const w of [-0.6, 0.6]) {
      k.box(q * u, (3.3 + low) / 2, w, 0.17, 3.3 - low, 0.17, STEEL, 10)
      k.box(q * u, 0.1, w, 0.42, 0.22, 0.42, 0x8f9294, 9)
    }
    for (let y = 0; y < 3; y++) {
      const a = 0.35 + y * 0.96
      k.rod([q * u, a, -0.6], [q * u, a + 0.96, 0.6], 0.03, STEEL, 10, 0.03, 5)
      k.rod([q * u, a, 0.6], [q * u, a + 0.96, -0.6], 0.03, STEEL, 10, 0.03, 5)
      k.rod([q * u, a + 0.96, -0.6], [q * u, a + 0.96, 0.6], 0.035, STEEL, 10, 0.035, 5)
    }
    for (let y = 0; y < 5; y++)
      k.box(
        q * u,
        0.55 + y * 0.11,
        0.695,
        0.175,
        0.055,
        0.015,
        y % 2 ? 0x17191b : 0xf4c22e,
        16,
        k.detail,
      )
  }
  for (const w of [-0.6, 0.6]) k.beam([-u - 0.2, 3.38, w], [u + 0.2, 3.38, w], 0.18, 0.2, STEEL, 10)
  // The box lies across the road. The tool of the game faces the side of the road.
  const base = k.at(0, 3.5, 0.62)
  base.yaw = p.yaw + Math.PI / 2
  W.box(n, base, -1, 0x1f5f86, (u + 0.35) * 2, 1.36, 1.24)
  for (const q of [-1, 1]) {
    const c = k.at(q * (u + 0.18), 5.02, 0.5)
    k.rod([q * (u + 0.18), 4.86, 0.5], [q * (u + 0.18), 5.0, 0.5], 0.05, 0x2c3238, 10)
    k.lit.box(c, 0.13, 0.13, 0.13, p.yaw, W.tone(0xff4a2a, 2.8), 16)
    n.spark(c, 0xff4a2a, 1, 0.34)
  }
  k.box(0, 4.44, 0.76, 3.5, 0.62, 0.05, 0xf1efe9, 16)
  return { v: 2.98, w: 0.72, name: 4.44, nameW: 0.8, paper: 0xf1efe9, ink: 0x173b55 }
}

/** Frost Fair: a timber gate under snow with fir and two lanterns. */
function fair(k) {
  const { edge, main, at, W, n } = k
  const u = edge + 0.72
  const RED = 0xa82a24
  for (const q of [-1, 1]) {
    const low = k.ground(q * u) - 0.4
    k.box(q * u, (3.95 + low) / 2, 0, 0.36, 3.95 - low, 0.36, RED, 19)
    // A white ribbon goes round the post.
    for (let y = 0; y < 8; y++)
      k.beam(
        [q * u - 0.19, 0.5 + y * 0.42, 0.185],
        [q * u + 0.19, 0.7 + y * 0.42, 0.185],
        0.02,
        0.09,
        0xf6efe2,
        16,
        k.detail,
      )
    k.box(q * u, 0.2, 0, 0.56, 0.5, 0.56, 0x8f8d8a, 8)
    k.box(q * u, 0.48, 0, 0.6, 0.08, 0.6, 0xffffff, 5)
    k.beam([q * u, 2.75, 0], [q * (u - 0.9), 3.6, 0], 0.16, 0.16, 0x5a4334, 19)
  }
  k.box(0, 3.72, 0, u * 2 + 0.9, 0.3, 0.42, 0x5a4334, 19)
  for (const side of [-1, 1]) {
    const line = lift => [
      at(-u - 0.75, 4.95 + lift, 0),
      at(u + 0.75, 4.95 + lift, 0),
      at(u + 0.75, 3.98 + lift, side * 0.78),
      at(-u - 0.75, 3.98 + lift, side * 0.78),
    ]
    const [a, b, c, d] = line(0)
    const [e, f, g, h] = line(0.2)
    const quad = (p, q, r, s, colour, kind) =>
      side > 0
        ? main.quad(q, p, s, r, colour, kind, 3, 1)
        : main.quad(p, q, r, s, colour, kind, 3, 1)
    quad(e, f, g, h, 0xffffff, 5)
    quad(h, g, c, d, 0xffffff, 5)
    quad(d, c, b, a, 0x6d3c33, 19)
  }
  for (const q of [-1, 1]) {
    const x = q * (u + 0.62)
    main.tri(at(x, 5.02, 0), at(x, 3.95, 0.72), at(x, 3.95, -0.72), 0x5a4334, 19)
    main.tri(at(x, 5.02, 0), at(x, 3.95, -0.72), at(x, 3.95, 0.72), 0x5a4334, 19)
    const c = q * (u - 0.36)
    k.rod([c, 3.58, 0.34], [c, 3.36, 0.34], 0.012, 0x2c3238, 10)
    k.box(c, 3.36, 0.34, 0.26, 0.05, 0.26, 0x2c3238, 10)
    k.box(c, 3.18, 0.34, 0.18, 0.3, 0.18, W.tone(0xffc27a, 2.5), 16, k.lit)
    k.box(c, 3.01, 0.34, 0.22, 0.05, 0.22, 0x2c3238, 10)
    n.spark(at(c, 3.18, 0.34), 0xffb45c, 1.1, 0.3)
  }
  k.box(0, 4.32, 0.74, 3.3, 0.56, 0.06, 0x7d211d, 19)
  k.box(0, 4.63, 0.72, 3.4, 0.09, 0.16, 0xffffff, 5)
  return { v: 3.1, w: 0.28, name: 4.32, nameW: 0.78, paper: 0x7d211d, ink: 0xffeccb }
}

const GATES = [garden, beach, forest, snow, port, fair, port, forest]

const VERTEX = `
attribute float part; varying vec2 st; varying float kind;
void main(){ st=uv; kind=part; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`
const FRAGMENT = `
uniform sampler2D words; uniform float row; uniform vec4 lamps; uniform vec3 paper; uniform vec3 ink; uniform float day;
varying vec2 st; varying float kind;
float word(vec2 at,float line){ return texture2D(words,vec2(at.x,(line+clamp(at.y,.02,.98))/${ROWS}.)).r; }
void main(){
  vec3 c;
  if(kind<.5){
    // The name, painted on wood or steel.
    c=mix(paper,ink,smoothstep(.35,.65,word(st,0.)))*day;
  } else if(kind<1.5){
    // A board of light dots, ${132} by ${30}.
    vec2 size=vec2(132.,30.); vec2 cell=st*size; vec2 dot_=fract(cell)-.5;
    float fine=clamp(1.4-length(fwidth(cell))*1.1,0.,1.);
    float on=smoothstep(.42,.6,word((floor(cell)+.5)/size,row));
    float round_=mix(.55,smoothstep(.47,.33,length(dot_)),fine);
    vec3 amber=row>=${FINISH}.?vec3(2.4,2.3,2.):row>=${FINAL}.?vec3(2.6,.42,.16):vec3(2.5,1.25,.2);
    c=vec3(.012,.013,.015)*(1.+day)+amber*on*round_+vec3(.03,.018,.006)*round_*(1.-on);
  } else {
    // A start lamp in a black ring.
    vec2 q=st*2.-1.; float r=length(q);
    if(r>1.) discard;
    float lit=step(kind-1.5,lamps.x);
    vec3 hot=lamps.y>.5?vec3(.25,2.6,.6):vec3(2.9,.16,.07);
    vec3 off=vec3(.075,.012,.01)*(1.+day)+vec3(.12)*smoothstep(.5,.0,length(q-vec2(-.3,.35)))*day;
    c=mix(vec3(.01),mix(off,hot*(1.15-.5*r),lit),smoothstep(.86,.78,r));
  }
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** The street signs still use an eight-row atlas. The gate has extra laps. */
export function words(W, lines, name, board, rows = 8) {
  const wide = 1024
  const high = 512
  const canvas = document.createElement('canvas')
  canvas.width = wide
  canvas.height = high
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  pen.fillStyle = '#000'
  pen.fillRect(0, 0, wide, high)
  pen.fillStyle = '#fff'
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  const row = high / rows
  lines.forEach((text, k) => {
    // A line of the picture is much longer than a board: stretch the letters
    // so that they have their own shape on the board.
    const stretch = wide / row / (k ? board : name)
    pen.setTransform(stretch, 0, 0, 1, wide / 2, (rows - 1 - k + 0.54) * row)
    pen.font = `${k ? 900 : 800} ${Math.floor(((k ? 54 : 48) * row) / 64)}px Archivo, "Arial Black", Arial, sans-serif`
    pen.fillText(text, 0, 0, (wide / stretch) * 0.93)
  })
  const { data } = pen.getImageData(0, 0, wide, high)
  const one = new Uint8Array(wide * high)
  // Row 0 of a picture in memory is the bottom of the texture.
  for (let y = 0; y < high; y++)
    for (let x = 0; x < wide; x++) one[y * wide + x] = data[((high - 1 - y) * wide + x) * 4]
  const map = new W.Data(one, wide, high, 1028)
  map.magFilter = 1006
  map.minFilter = 1008
  map.generateMipmaps = true
  map.anisotropy = 8
  map.needsUpdate = true
  return map
}

/**
 * Build the gate. `T` and `W` are the parts of the engine from the game. The
 * result has `update(race, time)`, which tells the board and the lamps.
 */
export function startgate(T, W, n) {
  const { track } = n
  const k = tools(n, W)
  const covered = n.covered(0)
  const face = covered
    ? { v: 2.5, w: 0.1, name: null, paper: 0, ink: 0 }
    : (GATES[track.region] ?? garden)(k)
  marks(k)

  // The board with its case and five lamps below it.
  const wide = 4.2
  const high = 0.95
  k.box(0, face.v, face.w - 0.07, wide + 0.12, high + 0.12, 0.12, 0x17191c, 10)
  k.box(0, face.v - 0.64, face.w - 0.07, 1.9, 0.34, 0.12, 0x17191c, 10)
  if (!covered)
    for (const u of [-1.1, 1.1])
      k.rod([u, face.v + 0.5, face.w - 0.08], [u, face.v + 0.85, face.w - 0.12], 0.03, 0x2c3238, 10)
  const at = []
  const uv = []
  const part = []
  const index = []
  const quad = (u, v, w, a, b, id) => {
    const first = part.length
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const p = k.at(u + (x * a) / 2, v + (y * b) / 2, w)
      at.push(p.x, p.y, p.z)
      uv.push(x * 0.5 + 0.5, y * 0.5 + 0.5)
      part.push(id)
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  quad(0, face.v, face.w, wide, high, 1)
  for (let q = 0; q < 5; q++) quad((q - 2) * 0.35, face.v - 0.64, face.w, 0.3, 0.3, 2 + q)
  if (face.name)
    quad(0, face.name, face.nameW, 3.1 * (face.small ?? 1), 0.44 * (face.small ?? 1), 0)
  const g = new T.Geometry()
  g.setAttribute('position', new T.Attribute(new Float32Array(at), 3))
  g.setAttribute('uv', new T.Attribute(new Float32Array(uv), 2))
  g.setAttribute('part', new T.Attribute(new Float32Array(part), 1))
  g.setIndex(new T.Attribute(new Uint16Array(index), 1))
  const lines = [
    track.name.toUpperCase(),
    'GET READY',
    'LAP 2',
    'LAP 3',
    'LAP 4',
    'LAP 5',
    'LAP 6',
    'LAP 7',
    'LAP 8',
    'FINAL LAP',
    'FINISH',
  ]
  const map = words(W, lines, 3.1 / 0.44, wide / high, ROWS)
  n.maps.gate = map
  const uniforms = {
    words: { value: map },
    row: { value: 1 },
    lamps: { value: new T.V3(0, 0, 0) },
    paper: { value: new T.Color(face.paper) },
    ink: { value: new T.Color(face.ink) },
    day: { value: 1 },
  }
  const mesh = new T.Mesh(
    g,
    new T.Shader({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, side: 2, fog: false }),
  )
  mesh.name = 'Start board'
  g.computeBoundingSphere?.()
  n.root.add(mesh)

  return {
    mesh,
    /** `light` is how bright the day is, 0 to 1. */
    update(race, car, light) {
      uniforms.day.value = 0.22 + 0.78 * light
      const lamps = uniforms.lamps.value
      const left = race?.countdown ?? 0
      uniforms.row.value = boardRow(race, car, track.length)
      if (left > 0) {
        lamps.set(lampsLit(left), 0)
        return
      }
      // The lamps stay green for the first moments of the race.
      lamps.set(left > -3 ? 5 : 0, 1)
    },
  }
}

/** Boxes on the road for the rovers before the start. */
function marks({ n, W }) {
  const { track } = n
  const out = n.batch('detail', track.sample(-1.5))
  const snowy = track.region === 3 || track.region === 5
  const colour = snowy ? 0xc9382f : 0xf2efe6
  const point = (s, d) => W.up(track.sample(s, d), 0.012)
  const slots =
    track.region >= 6
      ? Array.from({ length: 31 }, (_, i) => [
          0.48 + (i >> 1) * 1.28 + (i % 2) * 0.18,
          i % 2 ? 0.67 : -0.67,
        ])
      : GRID
  slots.forEach(([back, d]) => {
    // A line in front and two short sides, open at the back.
    const front = -back + 0.5
    const strip = (s0, s1, d0, d1) => {
      const parts = Math.max(1, Math.round(Math.max(Math.abs(s1 - s0), Math.abs(d1 - d0)) / 0.22))
      for (let q = 0; q < parts; q++) {
        const f = t => (Math.abs(s1 - s0) > Math.abs(d1 - d0) ? [s0 + (s1 - s0) * t, d0, d1] : null)
        const a = q / parts
        const b = (q + 1) / parts
        const long = f(a)
        const [p, r, t, v] = long
          ? [
              point(s0 + (s1 - s0) * a, d0),
              point(s0 + (s1 - s0) * a, d1),
              point(s0 + (s1 - s0) * b, d1),
              point(s0 + (s1 - s0) * b, d0),
            ]
          : [
              point(s0, d0 + (d1 - d0) * a),
              point(s0, d0 + (d1 - d0) * b),
              point(s1, d0 + (d1 - d0) * b),
              point(s1, d0 + (d1 - d0) * a),
            ]
        out.quad(p, r, t, v, colour, 16)
      }
    }
    strip(front - 0.055, front, d - 0.42, d + 0.42)
    for (const q of [-1, 1])
      strip(front - 0.4, front - 0.055, d + q * 0.42 - 0.0275, d + q * 0.42 + 0.0275)
  })
}
