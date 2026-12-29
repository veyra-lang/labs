import * as R from '../render/index.mjs'
import { MeshAssets } from '../render/glb.mjs'
import { parts } from './parts.mjs'
import { envelope } from './courier.mjs'
const tau = Math.PI * 2
const gold = '#f5b740',
  cream = '#fff0cc',
  timber = '#914829',
  plank = '#d68848',
  pine = '#0f5a60',
  coal = '#372f40',
  tile = '#d04833',
  sea = '#0f8792'
function random(seed) {
  let x = seed + 9375
  return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296
}
function stitch(g, color, x, y, z, w, h, pitch = 0) {
  g.add('box', color, x, y, z, w, h, 0.064, 0, pitch)
}
function pineTree(g, n, j) {
  const { add, push, pop } = g,
    h = n.height,
    w = n.width
  add('taper', '#654031', 0, h * 0.25, 0, 0.136 * w, h * 0.5, 0.136 * w)
  for (let k = 0; k < 4; k++) {
    const width = w * (1 - 0.178 * k)
    add(
      'fir',
      k % 2 ? n.color : j % 2 ? '#3f906b' : '#13645d',
      0,
      h * (0.394 + 0.141 * k),
      0,
      width,
      h * (0.512 - 0.029 * k),
      width,
      k * 1.25,
    )
  }
  add('fir', '#82b75b', 0, h * 0.933, 0, 0.206 * w, h * 0.195, 0.206 * w)
  const rand = random(j)
  for (let k = 0; k < 7; k++) {
    const a = rand() * tau,
      d = w * (0.11 + rand() * 0.31)
    add(
      'rock',
      k % 2 ? '#6ea241' : '#92b842',
      Math.sin(a) * d,
      0.13,
      Math.cos(a) * d,
      0.39,
      0.39,
      0.39,
    )
  }
}
function flowerPatch(g, x, y, z, size, j) {
  const { add, line, push, pop } = g
  const c = ['#fff2c9', '#ff9b37', '#ff6842', '#fee880', '#f68d8f'][j % 5]
  push(x, y, z, j * 1.74, 0, 0, size)
  add('petal', '#77a34a', 0, 0.073, 0.06, 0.139, 0.21, 0.316, 0, 0.72)
  add('petal', '#427957', 0.056, 0.091, -0.046, 0.151, 0.22, 0.28, 0, -0.8)
  line('#739243', 0, 0.02, 0, 0, 0.213, 0, 0.021, 'bar')
  for (let i = 0; i < 5; i++) {
    const a = (tau * i) / 5
    add('petal', c, 0.067 * Math.sin(a), 0.228, 0.065 * Math.cos(a), 0.132, 0.076, 0.143, a, -0.226)
  }
  add('bud', '#ffc842', 0, 0.25, 0, 0.092, 0.084, 0.093)
  pop()
}
function landing(g, n, index) {
  const { add } = g,
    w = n.width,
    d = n.depth,
    h = n.height
  const rand = random(index)
  add('box', '#775447', 0, -h * 0.5 - 0.19, 0, w, h, d)
  add(
    'box',
    '#ce9664',
    0,
    -Math.min(h, 0.86) * 0.5 - 0.105,
    0,
    w + 0.022,
    Math.min(h, 0.86),
    d + 0.024,
  )
  add('box', '#688541', 0, -0.243, 0, w + 0.065, 0.481, d + 0.067)
  add('box', n.color, 0, -0.111, 0, w + 0.084, 0.221, d + 0.084)
  if (n.skin !== 'meadow') return
  for (let side = 0; side < 4; side++) {
    const length = side % 2 ? d : w
    const count = Math.ceil(length / 0.83)
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count - 0.5
      const x = side % 2 ? (side === 1 ? 0.5 : -0.5) * w : t * w
      const z = side % 2 ? t * d : (side === 0 ? 0.5 : -0.5) * d
      const size = 0.66 + rand() * 0.71
      add(
        'rock',
        ['#9b6150', '#885d52', '#805758', '#a77157'][i % 4],
        x,
        -1.92 - rand(),
        z,
        size,
        3.55 + rand() * 1.25,
        size,
        rand() * 0.46,
      )
      add(
        'rock',
        ['#cc9364', '#c68956', '#dfa970'][i % 3],
        x,
        -0.682 - rand() * 0.23,
        z,
        size * 0.84,
        0.76 + rand() * 0.61,
        size * 0.85,
      )
      if (rand() > 0.26) add('rock', i % 2 ? n.color : '#699e49', x, -0.254, z, 0.73, 0.573, 0.72)
    }
  }
  for (let i = 0; i < Math.floor(d * 1.52); i++) {
    const z = ((i + 0.5) / Math.floor(d * 1.52)) * d - d * 0.5
    for (let k = -1; k <= 1; k++) {
      add(
        'box',
        ['#daaa6b', '#e2b074', '#d7a163', '#ebbe7e'][Math.floor(rand() * 4)],
        k * 0.66 + rand() * 0.07,
        0.007,
        z,
        0.61 + rand() * 0.035,
        0.039,
        0.614 + rand() * 0.026,
        (rand() - 0.5) * 0.11,
      )
    }
  }
  const count = Math.min(170, Math.floor(w * d * 0.89))
  for (let i = 0; i < count; i++) {
    const x = (rand() - 0.5) * (w - 0.13)
    if (Math.abs(x) < 1.17) continue
    const z = (rand() - 0.5) * (d - 0.12)
    if (i % 4 === 0) {
      for (let j = 0; j < 3; j++)
        flowerPatch(g, x + rand() * 0.37, 0.022, z + rand() * 0.45, 0.67 + rand() * 0.61, i + j)
    } else {
      for (let j = 0; j < 3; j++)
        add(
          'petal',
          i % 2 ? '#669b3f' : '#9bc746',
          x + j * 0.05,
          0.088,
          z,
          0.081,
          0.217 + rand() * 0.27,
          0.062,
          rand() * tau,
          0.29,
          j * 0.24 - 0.29,
        )
    }
  }
}
function bridge(g, n) {
  const { add, line } = g,
    w = n.width,
    d = n.depth,
    riseX = n.riseX ?? 0,
    riseZ = n.riseZ ?? 0
  const angle = Math.atan2(riseZ, d)
  const length = Math.hypot(d, riseZ)
  const count = Math.max(2, Math.ceil(length / 0.33))
  const tiltX = Math.atan2(riseX, w)
  const top = (x, z) => (x * riseX) / w + (z * riseZ) / d
  const beam = (x, y, r, c) =>
    line(c, x, top(x, -d * 0.5) + y, -d * 0.5, x, top(x, d * 0.5) + y, d * 0.5, r, 'box')
  for (let i = 0; i < count; i++) {
    const z = d * ((i + 0.5) / count - 0.5)
    add(
      'box',
      [plank, '#c27b42', '#e09d5b', '#cc8449'][i % 4],
      0,
      top(0, z) - 0.069,
      z,
      Math.hypot(w, riseX),
      0.142,
      (length / count) * 0.972,
      0,
      -angle,
      tiltX,
    )
  }
  for (const side of [-1, 1]) {
    const x = side * (w * 0.5 - 0.122)
    beam(x, -0.187, 0.23, timber)
    if (n.skin === 'wood') continue
    beam(x, 0.614, 0.087, cream)
    const posts = Math.max(2, Math.floor(length / 1.26))
    for (let i = 0; i <= posts; i++) {
      const z = (i / posts - 0.5) * (d - 0.12)
      add('box', timber, x, top(x, z) + 0.204, z, 0.133, 0.923, 0.135)
      add('box', tile, x, top(x, z) + 0.667, z, 0.172, 0.12, 0.171)
    }
  }
}
function cottage(g, n, id) {
  const { add, line, push, pop } = g,
    w = n.width,
    d = n.depth,
    h = n.height,
    roofH = w * 0.316
  const roof = id % 2 ? pine : tile
  add('box', n.color, 0, h * 0.5, 0, w, h, d)
  add('box', '#90634a', 0, 0.121, 0, w + 0.09, 0.246, d + 0.08)
  add('box', timber, 0, h - 0.107, 0, w + 0.1, 0.205, d + 0.081)
  add('gable', n.color, 0, h + roofH * 0.497, 0, w, roofH, d)
  const angle = Math.atan2(roofH, w * 0.5),
    segment = Math.hypot(w * 0.5, roofH)
  for (const side of [-1, 1]) {
    add(
      'box',
      roof,
      w * side * 0.254,
      h + roofH * 0.501,
      0,
      segment + 0.47,
      0.157,
      d + 0.67,
      0,
      0,
      -side * angle,
    )
    add('box', cream, side * (w * 0.5 + 0.159), h - 0.132, 0, 0.129, 0.15, d + 0.688)
    for (let i = 0; i < 11; i++) {
      const z = d * (i / 10 - 0.5)
      add(
        'box',
        roof,
        w * side * 0.254,
        h + roofH * 0.501 + 0.089,
        z,
        segment + 0.443,
        0.063,
        0.071,
        0,
        0,
        -side * angle,
      )
    }
    for (const dir of [-1, 1])
      add(
        'box',
        timber,
        side * (w * 0.5 - 0.059),
        h * 0.5,
        dir * (d * 0.5 - 0.058),
        0.178,
        h,
        0.183,
      )
  }
  for (let i = 0; i < 3; i++)
    add('box', timber, 0, h * (i + 1) * 0.233, 0, w + 0.032, 0.045, d + 0.035)
  add('rod', timber, 0, h + roofH + 0.14, 0, 0.153, d + 0.69, 0.153, 0, Math.PI * 0.5)
  add('box', tile, -w * 0.295, h + 0.718, -0.217, 0.4, 1.3, 0.446)
  add('box', cream, -w * 0.295, h + 1.371, -0.217, 0.49, 0.159, 0.539)
  add('box', coal, -w * 0.295, h + 1.473, -0.217, 0.427, 0.094, 0.468)
  for (let f = 0; f < 4; f++) {
    const front = f % 2 === 0
    const length = front ? w : d,
      depth = front ? d : w
    push(0, 0, 0, f * Math.PI * 0.5)
    if (front) {
      add('box', cream, 0, 0.94, depth * 0.5 + 0.05, 1.06, 1.87, 0.11)
      add('box', pine, 0, 0.873, depth * 0.5 + 0.125, 0.89, 1.699, 0.087)
      add('bud', gold, 0.277, 0.795, depth * 0.5 + 0.196, 0.103, 0.103, 0.093)
      envelope(g, 0, 1.33, depth * 0.5 + 0.186, 0.433, cream)
      add('box', timber, 0, 0.066, depth * 0.5 + 0.285, 1.309, 0.149, 0.554)
      for (let i = -3; i <= 3; i++)
        add(
          'box',
          i % 2 ? cream : roof,
          i * 0.211,
          2.016,
          depth * 0.5 + 0.341,
          0.217,
          0.126,
          0.86,
          0,
          0.299,
        )
      add('pipe', timber, 0, h + 0.407, depth * 0.5 + 0.044, 0.782, 0.141, 0.782, 0, Math.PI * 0.5)
      add('pipe', cream, 0, h + 0.407, depth * 0.5 + 0.119, 0.684, 0.064, 0.684, 0, Math.PI * 0.5)
      for (let j = 0; j < 12; j++) {
        const a = (tau * j) / 12
        add(
          'block',
          pine,
          0.286 * Math.sin(a),
          h + 0.407 + 0.286 * Math.cos(a),
          depth * 0.5 + 0.159,
          0.021,
          0.068,
          0.017,
          0,
          0,
          -a,
        )
      }
      line(coal, 0, h + 0.407, depth * 0.5 + 0.174, 0.113, h + 0.526, depth * 0.5 + 0.174, 0.027)
      line(coal, 0, h + 0.407, depth * 0.5 + 0.174, -0.192, h + 0.487, depth * 0.5 + 0.174, 0.025)
    }
    for (const side of [-1, 1]) {
      const x = side * length * (front ? 0.307 : 0.251)
      const z = depth * 0.5
      add('box', cream, x, 1.314, z + 0.057, 0.805, 1.037, 0.137)
      add('box', '#264961', x, 1.314, z + 0.146, 0.665, 0.868, 0.076)
      for (let a = 0; a < 2; a++)
        for (let b = 0; b < 2; b++)
          add(
            'box',
            b ? '#ffebaf' : '#ffc45c',
            x + (a - 0.5) * 0.323,
            1.314 + (b - 0.5) * 0.446,
            z + 0.191,
            0.275,
            0.396,
            0.026,
            0,
            0,
            0,
            true,
          )
      add('box', roof, x, 0.763, z + 0.196, 0.961, 0.171, 0.306)
      for (let j = 0; j < 6; j++) {
        add('bud', '#42874e', x - 0.333 + j * 0.132, 0.929, z + 0.262, 0.24, 0.247, 0.249)
        add(
          'bud',
          j % 3 ? '#fb7843' : '#ffd376',
          x - 0.328 + j * 0.13,
          1.032,
          z + 0.316,
          0.156,
          0.121,
          0.121,
        )
      }
    }
    pop()
  }
}
function wall(g, n) {
  const { add } = g,
    w = n.width,
    h = n.height,
    d = n.depth
  add('box', n.color, 0, h * 0.5, 0, w, h, d)
  if (n.skin === 'arch') {
    add('box', cream, 0, 0.058, 0, w + 0.119, 0.112, d + 0.093)
    for (let i = -3; i <= 3; i++) {
      for (const side of [-1, 1])
        add(
          'box',
          gold,
          i * 0.455 + 0.073 * side,
          0.296,
          d * 0.5 + 0.033,
          0.211,
          0.077,
          0.064,
          0,
          0,
          side * 0.576,
        )
    }
    for (const side of [-1, 1]) {
      add('box', gold, w * 0.417 * side, h + 0.155, 0, 0.105, 0.311, 0.107)
      add('bud', '#fdee9c', w * 0.417 * side, h + 0.327, 0, 0.171, 0.173, 0.172, 0, 0, 0, true)
    }
  } else if (n.skin === 'post') {
    add('box', pine, 0, 0.312, 0, w + 0.104, 0.613, d + 0.127)
    for (let i = 0; i < 3; i++)
      add('box', cream, 0, 0.64 + i * 0.527, 0, w + 0.039, 0.094, d + 0.06)
  } else if (n.skin === 'beam' || n.kind === 'door') {
    const across = w > d
    for (const side of [-1, 1]) {
      add(
        'box',
        timber,
        across ? side * (w * 0.5 - 0.059) : 0,
        h * 0.5,
        across ? 0 : side * (d * 0.5 - 0.059),
        across ? 0.138 : w + 0.084,
        h + 0.103,
        across ? d + 0.078 : 0.157,
      )
      add('box', cream, 0, h * 0.5 + side * (h * 0.5 - 0.11), 0, w + 0.026, 0.099, d + 0.068)
    }
    for (let i = 0; i < 9; i++)
      add('box', n.color, 0, ((i + 0.5) * h) / 9, 0, w + 0.017, (h / 9) * 0.94, d + 0.018)
  }
}
function lift(g, n) {
  const { add, line } = g,
    w = n.width,
    d = n.depth
  add('box', pine, 0, -0.158, 0, w, 0.324, d)
  for (let i = 0; i < 6; i++)
    add('box', plank, 0, -0.079, (i / 5 - 0.5) * (d - 0.407), w - 0.061, 0.159, 0.39)
  for (const side of [-1, 1]) {
    add('box', tile, side * (w * 0.5 - 0.095), 0.29, 0, 0.13, 0.61, d)
    add('box', cream, side * (w * 0.5 - 0.095), 0.66, 0, 0.157, 0.112, d)
    line(coal, side * (w * 0.5 - 0.095), 0.62, 0, side * 0.399, 2.34, 0, 0.086)
  }
  add('box', pine, 0, 2.34, 0, 1.173, 0.327, 0.592)
  for (const z of [-0.21, 0.21])
    add('pipe', gold, 0, 2.623, z, 0.333, 0.167, 0.334, 0, 0, Math.PI * 0.5)
}
function portal(g, n, t) {
  const { add, line } = g
  if (n.skin !== 'bell') {
    add('loop', gold, 0, n.height * 0.53, 0, n.width, n.height, Math.min(n.width, n.height))
    add('rod', pine, 0, 0.093, 0, n.width, 0.186, n.width)
    return
  }
  for (const sign of [-1, 1]) {
    add('box', timber, sign * 1.08, 1.199, 0, 0.204, 2.438, 0.245)
    add('box', cream, sign * 1.08, 0.352, 0, 0.28, 0.711, 0.336)
    add('box', pine, sign * 1.08, 0.738, 0, 0.292, 0.112, 0.341)
    add('box', tile, sign * 0.627, 2.916, 0, 1.582, 0.181, 1.36, 0, 0, -sign * 0.423)
    line(cream, sign * 1.06, 1.786, 0, sign * 0.39, 2.443, 0, 0.129, 'box')
  }
  add('box', pine, 0, 2.482, 0, 2.61, 0.251, 0.422)
  add('bar', coal, 0, 2.193, 0, 0.068, 0.441, 0.067)
  add('taper', gold, 0, 1.931, 0, 0.647, 0.52, 0.65)
  add('rod', gold, 0, 1.689, 0, 0.75, 0.098, 0.75)
  add('ball', coal, Math.sin(t * 2.7) * 0.078, 1.608, 0, 0.13, 0.13, 0.13)
  add('box', cream, 0, 0.046, 0, 2.731, 0.107, 1.395)
}
function sprout(g, n, t) {
  const { add, line, push, pop } = g
  if (n.skin === 'cap') {
    for (let j = -5; j <= 5; j++)
      add('box', j % 2 ? tile : cream, j * 0.385, 0, 0, 0.39, 0.145, 1.025, 0, 0.274)
    return
  }
  if (n.skin === 'tower') {
    for (const sign of [-1, 1])
      add('box', pine, sign * 1.31, n.height * 0.5, 0, 0.173, n.height, 0.144)
    add('box', pine, 0, n.height, 0, 2.99, 0.23, 0.184)
    add('box', gold, 0, n.height - 0.399, 0, 0.46, 0.74, 0.36)
    return
  }
  if (n.skin === 'ring') {
    add('loop', gold, 0, 0, 0, 4.84, 4.84, 1.76)
    add('loop', cream, 0, 0, 0, 4.61, 4.61, 1.09, 0, 0, 0, true)
    for (let i = 0; i < 14; i++) {
      const phi = (tau * i) / 14 + t * 0.22
      add(
        'petal',
        i % 2 ? gold : cream,
        2.49 * Math.sin(phi),
        2.49 * Math.cos(phi),
        0,
        0.136,
        0.293,
        0.123,
        0,
        0,
        -phi,
        true,
      )
    }
    return
  }
  add('bar', timber, 0, n.height * 0.5, 0, 0.093, n.height, 0.092)
  add('ball', gold, 0, n.height, 0, 0.144, 0.151, 0.146)
  add('flag', n.color, 0.42, n.height - 0.446, 0, 0.838, 0.55, 1)
}
function model(g, n, j, t, s) {
  const { add, line, push, pop } = g
  if (n.kind === 'floor') {
    if (n.skin === 'cable') lift(g, n)
    else if (n.riseX || n.riseZ || n.skin === 'wood') bridge(g, n)
    else landing(g, n, j)
  } else if (n.kind === 'door' || n.kind === 'wall') {
    if (n.skin === 'lodge') cottage(g, n, j)
    else wall(g, n)
  } else if (n.kind === 'tree') pineTree(g, n, j)
  else if (n.kind === 'grass') {
    for (let k = 0; k < 8; k++)
      flowerPatch(
        g,
        Math.sin(j + k) * n.width * 0.34,
        0.02,
        Math.cos(1.7 * k) * n.depth * 0.31,
        n.height * 2,
        k,
      )
  } else if (n.kind === 'portal') portal(g, n, t)
  else if (n.kind === 'light') {
    push(
      0,
      0.35 + Math.sin(t * 2.77 + j) * 0.104,
      0,
      Math.sin(t * 1.84 + j) * 0.316,
      0,
      0.117 * Math.sin(t * 1.11 + j),
      0.68,
    )
    envelope(g, 0, 0, 0, 1, cream, true)
    for (let k = 0; k < 5; k++) {
      const q = t * 0.82 + (tau * k) / 5
      add(
        'petal',
        gold,
        0.864 * Math.sin(q),
        0.398 * Math.cos(q * 2 + j),
        0.586 * Math.cos(q),
        0.065,
        0.16,
        0.064,
        0,
        0,
        0,
        true,
      )
    }
    pop()
  } else if (n.kind === 'pad' || n.kind === 'switch') {
    const c = n.kind === 'pad' ? n.color : sea
    add('box', pine, 0, 0.045, 0, n.width, 0.09, n.depth)
    add('box', c, 0, 0.114, 0, n.width - 0.081, 0.087, n.depth - 0.086)
    for (let j = -1; j <= 1; j++)
      for (const side of [-1, 1])
        add('block', cream, side * 0.159, 0.165, j * 0.275, 0.393, 0.02, 0.094, -side * 0.41)
  } else if (n.kind === 'flag') {
    const x = n.skin === 'dawn' ? n.width * 0.46 : 0
    add('rod', gold, x, 0.99, 0, 0.064, 1.98, 0.065)
    add('ball', gold, x, 2, 0, 0.122, 0.123, 0.123)
    add('flag', s.checkpoint === j ? tile : n.color, x + 0.384, 1.662, 0, 0.765, 0.486, 1)
  } else if (n.kind === 'hazard') {
    add('block', n.color, 0, 0.059, 0, n.width, 0.118, n.depth)
    const count = Math.max(1, Math.floor(n.width / 0.24))
    for (let j = 0; j < count; j++)
      add(
        'cone',
        cream,
        n.width * ((j + 0.5) / count - 0.5),
        n.height * 0.54,
        0,
        (n.width / count) * 0.9,
        n.height,
        n.depth * 0.86,
      )
  } else if (n.kind === 'decor') sprout(g, n, t)
}
export function courseView(root, lib, rig) {
  const deck = parts(root, lib, true),
    moving = parts(root, lib),
    assetGroup = new R.Group()
  root.add(assetGroup)
  let { nodes, a, s } = rig,
    p = a.item
  const art = new MeshAssets()
  art.setup(rig.project.scene, nodes)
  const artists = [],
    live = []
  deck.begin()
  for (let j = 0; j < nodes.length; j++) {
    const n = nodes[j]
    if (n.kind === 'player' || n.kind === 'group') continue
    if (n.asset) {
      const asset = art.get(n.asset).instance(n)
      asset.userData.item = j
      artists.push({ j, asset })
      assetGroup.add(asset)
      continue
    }
    if (
      a.moving[j] ||
      ['light', 'portal', 'door', 'flag', 'switch'].includes(n.kind) ||
      ['kite', 'ring'].includes(n.skin)
    ) {
      live.push(j)
      continue
    }
    deck.owner = j
    deck.push(p.x[j], p.y[j], p.z[j])
    model(deck, n, j, 0, s)
    deck.pop()
  }
  const tower = nodes.findIndex(n => n.id === 'liftA' && n.skin === 'tower')
  const far = nodes.findIndex(n => n.id === 'liftB' && n.skin === 'tower')
  if (tower >= 0 && far >= 0) {
    deck.owner = tower
    deck.line(
      coal,
      p.x[tower],
      p.y[tower] + nodes[tower].height - 0.53,
      p.z[tower],
      p.x[far],
      p.y[far] + nodes[far].height - 0.53,
      p.z[far],
      0.047,
    )
  }
  deck.finish()
  function update(time) {
    moving.begin()
    for (const j of live) {
      if (!p.enabled[j]) continue
      const n = nodes[j]
      moving.owner = j
      moving.push(p.x[j], p.y[j], p.z[j])
      model(moving, n, j, time, s)
      moving.pop()
    }
    moving.finish()
    for (const { j, asset } of artists) {
      asset.visible = !!p.enabled[j]
      asset.position.set(p.x[j], p.y[j], p.z[j])
      if (asset.sampleClip)
        asset.rotation.y = asset.sampleClip(s.tick, { vx: 0, vz: 0, grounded: true })
    }
  }
  function hit(ray) {
    const hits = ray.intersectObjects([deck.group, moving.group, assetGroup], true)
    for (const result of hits) {
      const obj = result.object
      if (result.instanceId !== undefined) {
        const id = obj.userData.owners?.[result.instanceId]
        if (id >= 0) return id
      }
      for (let cursor = obj; cursor; cursor = cursor.parent)
        if (cursor.userData.item !== undefined) return cursor.userData.item
    }
    return -1
  }
  return {
    update,
    hit,
    setController(next) {
      rig = next
      nodes = rig.nodes
      a = rig.a
      s = rig.s
      p = a.item
    },
    dispose() {
      deck.dispose()
      moving.dispose()
      art.dispose()
      assetGroup.removeFromParent()
    },
  }
}
