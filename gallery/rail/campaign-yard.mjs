import * as R from '../../packages/engine/render/index.mjs'
import { carriage } from './models.mjs'

const districts = [
  [
    '#7baa4c',
    '#528237',
    '#e5bd31',
    '#cf3c2c',
    '#197473',
    '#f7efd2',
    '#256847',
    '#204d39',
    '#fffcce',
    '#eab963',
  ],
  [
    '#a1b982',
    '#87ab8a',
    '#f0c781',
    '#208499',
    '#297bb1',
    '#fff0d9',
    '#3a8168',
    '#296254',
    '#fff8dd',
    '#f0cd91',
  ],
  [
    '#d29d44',
    '#ac7443',
    '#f1c754',
    '#a02824',
    '#508a7d',
    '#fff3d4',
    '#9d5524',
    '#73321e',
    '#ffe7b2',
    '#e68338',
  ],
  [
    '#d7e8ef',
    '#a5c9d4',
    '#ebf4ff',
    '#2f628e',
    '#7cacc5',
    '#fff5ce',
    '#45788a',
    '#335c63',
    '#f8fbff',
    '#f0f9ff',
  ],
  [
    '#26365b',
    '#183850',
    '#354259',
    '#cc5a39',
    '#285681',
    '#ffe6ab',
    '#2c5364',
    '#213451',
    '#e9d8bd',
    '#ff985b',
  ],
]
const ink = '#1c2934',
  metal = '#675343',
  ochre = '#d99646'
export const liveries = [
  '#db3636',
  '#ffac06',
  '#2885bd',
  '#138671',
  '#af4590',
  '#de6a25',
  '#51439c',
]
const tau = 2 * Math.PI
const river = (z, k) =>
  -10.62 + k * 3.438 + 0.465 * Math.sin(z * 0.724) + 0.537 * Math.sin(z * 0.317 + 1.6)
function terrain(p, k, clock) {
  const mat = new R.Standard({
    color: '#ffffff',
    roughness: 0.89,
    uniforms: {
      land: { value: new R.RGB(p[0]) },
      soil: { value: new R.RGB(p[1]) },
      fieldTone: { value: new R.RGB(p[2]) },
      river: { value: new R.RGB(p[4]) },
      mapClock: clock,
      channel: { value: -10.62 + k * 3.438 },
    },
  })
  mat.patch = shader => {
    shader.fragment = shader.fragment
      .replace(
        'void main(){',
        `
      uniform vec3 land,soil,fieldTone,river;
      uniform float mapClock,channel;
      float settle(vec2 p){
        vec3 a=fract(vec3(p.xyx)*.1031);
        a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float grain(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(settle(i),settle(i+vec2(1.,0.)),f.x),
         mix(settle(i+vec2(0.,1.)),settle(i+1.),f.x),f.y);
      }
      void main(){`,
      )
      .replace(
        '// surface',
        `
      vec2 uv=worldPoint.xz;
      float bend=uv.x+1.52*sin(uv.y*.243);
      float plots=grain(vec2(bend,uv.y)*.196);
      float leaves=grain(uv*5.48);
      float dust=grain(uv*27.42);
      float lines=sin(21.3*bend+uv.y);
      float crop=smoothstep(.555,.637,plots+.131*sin(.181*uv.x));
      vec3 meadow=mix(soil,land,.29+.47*leaves+.314*dust);
      albedo=mix(meadow,fieldTone*(.924+.063*lines+.143*leaves),crop);
      float bank=abs(uv.x-channel-.465*sin(uv.y*.724)-.537*sin(uv.y*.317+1.6));
      float ripple=grain(uv*vec2(7.7,1.671)+vec2(.0,mapClock*.609));
      float flow=1.-smoothstep(.795,.918,bank+.126*leaves);
      float rim=1.-smoothstep(.66,.886,bank-.163*leaves);
      albedo=mix(albedo,mix(vec3(.604,.419,.179),river*(.729+.584*ripple),rim),1.-smoothstep(.91,1.098,bank+.075*leaves));
      albedo+=vec3(.372,.572,.459)*flow*smoothstep(.791,.948,ripple);
      roughnessValue=.812-.468*flow;
      normalView=normalize(normalView+vec3(.077*leaves,0.,.061*ripple));
      `,
      )
    return shader
  }
  return mat
}

function scenery(app, scene, district, paths, clock) {
  const p = districts[district]
  const snow = district === 3,
    coast = district === 1,
    night = district === 4
  const root = new R.Group(),
    slots = new Map()
  scene.add(root)
  const mat = new R.Standard({ roughness: 0.74, metalness: 0.032, flatShading: false })
  const lit = new R.Flat()
  const pieces = {
    block: R.box(),
    rock: R.dodecahedron(0.52),
    leaf: R.icosahedron(0.53),
    roof: R.cone(0.53, 1, 7),
    post: R.cylinder(0.5, 0.5, 1, 9),
    bulb: R.sphere(0.52, 9, 7),
    shed: R.roundedBox(1, 1, 1, 1, 0.082),
  }
  const tmp = new R.Node(),
    tone = new R.RGB()
  function part(what, col, x, y, z, w, h, d, yaw = 0, tilt = 0, roll = 0, glow = false) {
    const key = what + (glow ? '/lit' : '')
    if (!slots.has(key)) slots.set(key, { form: pieces[what], glow, rows: [] })
    const rows = slots.get(key).rows
    tmp.position.set(x, y, z)
    tmp.scale.set(w, h, d)
    tmp.rotation.set(tilt, yaw, roll, 'YXZ')
    tmp.updateMatrix()
    rows.push([tmp.matrix.clone(), col])
  }
  const box = (...args) => part('block', ...args)
  const peg = (...args) => part('post', ...args)
  const pebble = (...args) => part('rock', ...args)
  const light = (color, x, y, z, w, h, d) => part('block', color, x, y, z, w, h, d, 0, 0, 0, true)
  const field = new R.Mesh(R.plane(120, 116), terrain(p, district, clock))
  field.rotation.x = -Math.PI * 0.5
  field.receiveShadow = true
  field.position.y = -0.173
  root.add(field)
  let seed = 911837 + app.get('homeId') * 7117
  const dice = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  function station(x, z, k, side) {
    const c = p[3],
      wall = snow ? '#b74b35' : p[5],
      roof = night ? '#855247' : '#344450'
    box('#e0b785', x, -0.018, z, 3.54, 0.291, 1.74)
    box('#ffedac', x, 0.115, z - 0.739 * side, 3.498, 0.061, 0.14)
    box(wall, x, 0.719, z + 0.318 * side, 2.369, 1.12, 1.017)
    for (const sign of [-1, 1]) {
      box(roof, x, 1.473, z + 0.317 * side + sign * 0.318, 2.78, 0.114, 0.792, 0, sign * 0.669)
      for (let j = 0; j < 6; j++)
        box(
          '#485463',
          x + (j - 2.5) * 0.443,
          1.512,
          z + 0.317 * side + sign * 0.317,
          0.037,
          0.089,
          0.786,
          0,
          sign * 0.669,
        )
      box(ink, x + sign * 0.69, 0.692, z - 0.202 * side, 0.433, 0.53, 0.127)
      light(
        night ? '#ffda78' : '#95b3b0',
        x + sign * 0.69,
        0.707,
        z - 0.278 * side,
        0.324,
        0.414,
        0.062,
      )
      box(roof, x + sign * 0.69, 0.706, z - 0.318 * side, 0.034, 0.467, 0.043)
      peg('#fffae1', x + sign * 1.072, 0.637, z - 0.566 * side, 0.063, 1.038, 0.063)
      box(metal, x + sign * 1.427, 0.294, z - 0.338 * side, 0.52, 0.324, 0.389)
      for (let i = 0; i < 5; i++) {
        const a = (tau * i) / 5
        pebble(
          i % 2 ? p[3] : '#eba725',
          x + sign * 1.427 + 0.183 * Math.sin(a),
          0.516 + 0.04 * Math.cos(a),
          z - 0.344 * side + 0.13 * Math.cos(a),
          0.193,
          0.17,
          0.182,
        )
      }
    }
    box(metal, x, 0.612, z - 0.241 * side, 0.495, 0.938, 0.181)
    box('#2c3c4a', x, 0.637, z - 0.343 * side, 0.362, 0.781, 0.069)
    box(c, x, 1.107, z - 0.416 * side, 2.349, 0.119, 0.882, 0, -side * 0.319)
    for (let i = 0; i < 11; i++)
      part(
        'shed',
        i % 2 === 0 ? c : '#f5794d',
        x + (i - 5) * 0.209,
        0.906,
        z - 0.821 * side,
        0.216,
        0.224,
        0.103,
      )
    box('#f1d59d', x + 0.917, 1.691, z + 0.371 * side, 0.291, 0.67, 0.316)
    box(roof, x + 0.917, 2.058, z + 0.371 * side, 0.397, 0.121, 0.394)
    for (const n of [-1, 1]) {
      const xx = x + n * 1.673
      peg(ink, xx, 0.72, z - 0.581 * side, 0.057, 1.374, 0.057)
      part('bulb', p[9], xx, 1.441, z - 0.581 * side, 0.191, 0.28, 0.184, 0, 0, 0, true)
    }
  }
  function house(x, z, k) {
    const y = night ? 1.231 + dice() * 2.38 : 0.742 + 0.46 * dice()
    const roof = coast ? '#155877' : night ? '#324169' : '#aa3926'
    box(p[5], x, y * 0.5 - 0.093, z, 1.434, y, 1.126)
    for (const s of [-1, 1]) {
      box(snow ? '#dce4ef' : roof, x, y + 0.116, z + s * 0.348, 1.691, 0.129, 0.892, 0, s * 0.619)
      for (let k = 0; k < (night ? 3 : 1); k++)
        for (let n = 0; n < 3; n++) {
          const height = (0.292 + (0.637 * (k + 0.64)) / (night ? 3 : 1)) * y
          if (night && dice() < 0.23) continue
          light(
            night ? (k % 2 ? '#ffb93d' : '#fff4c2') : ink,
            x + (n - 1) * 0.435,
            height - 0.18,
            z + s * 0.568,
            0.212,
            0.274,
            0.038,
          )
        }
    }
    box(metal, x, 0.211, z + 0.588, 0.317, 0.656, 0.049)
    box('#6e4644', x + 0.472, y + 0.431, z, 0.157, 0.531, 0.197)
  }
  function tree(x, z, h) {
    const frost = snow && dice() < 0.77,
      leaf = district === 2
    peg('#703722', x, 0.161 * h - 0.131, z, 0.157 * h, 0.56 * h, 0.143 * h)
    if (leaf) {
      for (let j = 0; j < 5; j++) {
        const a = j * 2.39
        part(
          'leaf',
          j % 3 ? '#ac5725' : '#e69b29',
          x + 0.174 * h * Math.cos(a),
          0.736 * h + 0.104 * Math.sin(a),
          z + 0.168 * h * Math.sin(a),
          0.53 * h,
          0.593 * h,
          0.517 * h,
          a,
        )
      }
      return
    }
    for (let j = 0; j < 4; j++) {
      const d = (0.766 - j * 0.116) * h
      part(
        'roof',
        j % 3 ? p[6] : p[7],
        x,
        (0.34 + j * 0.168) * h - 0.118,
        z,
        d,
        0.572 * h,
        d,
        0.74 * j,
      )
      if (frost && j % 2)
        part(
          'roof',
          '#eaf7fc',
          x,
          (0.441 + j * 0.168) * h - 0.118,
          z,
          d * 0.783,
          0.41 * h,
          d * 0.783,
          0.74 * j,
        )
    }
  }
  const reserved = []
  for (const path of paths) {
    if (!path) continue
    for (const pt of path) reserved.push([pt.x, pt.z])
  }
  // One landmark inside the railway and one beyond it, chosen from
  // clearings wide enough to remain readable in both camera directions.
  function landmark(x, z) {
    if (coast) {
      for (let j = 0; j < 8; j++) {
        const angle = j * 0.785
        pebble(
          '#84818a',
          x + 0.669 * Math.cos(angle),
          0.093,
          z + 0.669 * Math.sin(angle),
          0.678,
          0.736,
          0.678,
        )
      }
      for (let j = 0; j < 6; j++) {
        const d = 1.164 - 0.109 * j
        peg(j % 2 ? '#ce3c2b' : '#f9f0e2', x, 0.221 + j * 0.323, z, d, 0.351, d)
      }
      peg(ink, x, 1.976, z, 1.15, 0.146, 1.15)
      part('bulb', '#fff7a4', x, 2.284, z, 0.741, 0.511, 0.741, 0, 0, 0, true)
      for (let j = 0; j < 6; j++) {
        const angle = (j * Math.PI) / 3
        peg(
          ink,
          x + 0.419 * Math.cos(angle),
          2.263,
          z + 0.419 * Math.sin(angle),
          0.061,
          0.533,
          0.061,
        )
      }
      part('roof', '#e73d25', x, 2.686, z, 1.132, 0.327, 1.132)
      peg('#fffcd1', x, 2.991, z, 0.072, 0.428, 0.072)
    } else if (district === 2) {
      // A circular orchard laid out around a red cider press.
      peg('#503529', x, 0.1, z, 1.71, 0.328, 1.71)
      peg('#af4c23', x, 0.319, z, 1.491, 0.217, 1.491)
      for (let j = 0; j < 15; j++) {
        const theta = j * 2.39,
          r = 0.135 * Math.sqrt(j)
        part(
          'bulb',
          j % 3 ? '#ca2522' : '#f9b336',
          x + r * Math.cos(theta),
          0.47 + 0.064 * (j % 3),
          z + r * Math.sin(theta),
          0.346,
          0.336,
          0.346,
        )
      }
      for (const sign of [-1, 1]) box('#7e4227', x + 0.705 * sign, 0.817, z, 0.149, 1.5, 0.201)
      box('#714429', x, 1.541, z, 1.703, 0.143, 0.241)
      peg(ink, x, 1.494, z, 0.137, 0.962, 0.137)
      peg('#eab94e', x, 1.049, z, 1.054, 0.151, 1.054)
      box('#c45421', x, 1.911, z, 1.051, 0.111, 0.14, Math.PI * 0.278)
    } else if (snow) {
      // A blue glacier terminating at the snow line.
      for (let j = 0; j < 8; j++) {
        const theta = j * 2.39,
          r = 0.229 * Math.sqrt(j),
          h = 2.561 - 1.773 * r
        part(
          'roof',
          j % 2 ? '#5c8fbb' : '#7dafcd',
          x + r * Math.cos(theta),
          h * 0.399,
          z + r * Math.sin(theta),
          1.01,
          h,
          0.872,
          theta,
          0.112,
          0.155,
        )
        part(
          'roof',
          '#f2fbff',
          x + r * Math.cos(theta) - h * 0.061,
          h * 0.725,
          z + r * Math.sin(theta) + h * 0.044,
          0.419,
          h * 0.404,
          0.361,
          theta,
          0.112,
          0.155,
        )
      }
    } else if (night) {
      // Illuminated brass crown of the water tower.
      peg('#935146', x, 0.801, z, 1.24, 2.064, 1.24)
      for (let j = 0; j < 3; j++) {
        peg(ink, x, 0.251 + 0.48 * j, z, 1.456, 0.117, 1.456)
        for (let l = 0; l < 9; l++) {
          const theta = (l * 2 * Math.PI) / 9
          part(
            'block',
            j % 2 ? '#fffbd8' : '#ffd370',
            x + 0.627 * Math.sin(theta),
            0.5 + 0.48 * j,
            z + 0.627 * Math.cos(theta),
            0.214,
            0.255,
            0.077,
            theta,
            0,
            0,
            true,
          )
        }
      }
      peg('#d9945b', x, 1.749, z, 1.644, 0.162, 1.644)
      part('roof', '#365985', x, 2.182, z, 1.828, 0.882, 1.828)
      part('bulb', '#ffe377', x, 2.728, z, 0.327, 0.416, 0.327, 0, 0, 0, true)
    } else {
      // The village bandstand has a canvas roof with twelve sewn panels.
      peg('#71371f', x, 0.042, z, 1.907, 0.311, 1.907)
      peg('#f0b857', x, 0.23, z, 1.668, 0.117, 1.668)
      for (let j = 0; j < 12; j++) {
        const t = (j * Math.PI) / 6,
          sn = Math.sin(t),
          cs = Math.cos(t)
        if (j % 2 === 0) peg('#f2dfaf', x + 0.721 * sn, 0.67, z + 0.721 * cs, 0.092, 1.072, 0.092)
        box(
          j % 2 ? '#c73825' : '#ffebb0',
          x + 0.583 * sn,
          1.284,
          z + 0.583 * cs,
          0.38,
          0.109,
          0.791,
          t,
          0.402,
        )
      }
      part('roof', '#b42b20', x, 1.553, z, 0.864, 0.302, 0.864)
      peg('#ecbc47', x, 1.83, z, 0.07, 0.513, 0.07)
      box('#ff523a', x + 0.208, 1.957, z, 0.424, 0.234, 0.059)
    }
  }
  for (const outside of [false, true]) {
    const order = [0, 1, 2, 3, 4, 5].sort(
      (a, b) => Math.cos(a * 1.897 + app.get('homeId')) - Math.cos(b * 1.897 + app.get('homeId')),
    )
    for (const j of order) {
      const x = (j - 2.5) * 4.397,
        z = outside
          ? 6.12
          : (app.a['homeNode.z'][2 * j] +
              app.a['homeNode.z'][2 * j + 1] +
              app.a['homeNode.z'][2 * j + 2] +
              app.a['homeNode.z'][2 * j + 3]) *
            0.25
      if (
        Math.abs(x - river(z, district)) < 1.793 ||
        reserved.some(([a, b]) => (x - a) ** 2 + (z - b) ** 2 < 1.81 ** 2)
      )
        continue
      landmark(x, z)
      reserved.push([x, z])
      break
    }
  }
  for (let i = 0; i < 980; i++) {
    const x = 34 * dice() - 17,
      z = 22 * dice() - 11,
      h = 0.937 + dice() * 1.812
    if (
      Math.abs(x - river(z, district)) < 1.03 ||
      reserved.some(([a, b]) => (x - a) ** 2 + (z - b) ** 2 < (1.141 + 0.256 * h) ** 2)
    )
      continue
    if (Math.abs(x) > 11.072 && Math.abs(z) > 1.342 && Math.abs(z) < 7.447) continue
    if (i % 11 === 1 && Math.abs(z) > 6.39) {
      house(x, z, i)
      continue
    }
    if (i % 3 === 0) tree(x, z, h)
    else if (i % 2) pebble(dice() > 0.35 ? p[6] : p[1], x, 0.076, z, 0.51, 0.447, 0.584)
    else part('leaf', i % 4 ? p[2] : '#e4dd8a', x, 0.023, z, 0.608, 0.283, 0.597)
  }
  for (let j = 0; j < 153; j++) {
    const z = dice() * 23 - 11.5,
      x = river(z, district) + (j % 2 ? 1 : -1) * (0.863 + dice() * 0.253)
    if (reserved.some(([a, b]) => (x - a) ** 2 + (z - b) ** 2 < 0.82)) continue
    const radius = 0.133 + dice() * 0.323
    pebble(j % 3 ? '#9b967d' : '#d7c8ab', x, -0.042, z, radius, radius * 0.881, radius)
  }
  const rails = []
  for (const [id, path] of paths.entries()) {
    if (!path) continue
    for (let k = 1; k < path.length; k++) {
      const u = path[k - 1],
        v = path[k],
        x = (u.x + v.x) * 0.5,
        z = (u.z + v.z) * 0.5
      const length = Math.hypot(u.x - v.x, u.z - v.z),
        yaw = Math.atan2(u.z - v.z, v.x - u.x)
      const bridge = Math.abs(x - river(z, district)) < 1.07
      box(
        bridge ? '#704131' : '#948474',
        x,
        -0.021,
        z,
        length + 0.05,
        0.233,
        bridge ? 1.146 : 0.941,
        yaw,
      )
      box(bridge ? '#9b5b32' : '#794937', x, 0.118, z, 0.127, 0.072, 0.907, yaw)
      for (const sign of [-1, 1]) {
        const px = x + Math.sin(yaw) * 0.266 * sign,
          pz = z + Math.cos(yaw) * 0.266 * sign
        box('#33363c', px, 0.184, pz, length + 0.058, 0.097, 0.097, yaw)
        box('#dcceab', px, 0.239, pz, length + 0.06, 0.024, 0.062, yaw)
        if (bridge)
          box(
            ink,
            x + Math.sin(yaw) * 0.492 * sign,
            0.093,
            z + Math.cos(yaw) * 0.492 * sign,
            length + 0.061,
            0.199,
            0.067,
            yaw,
          )
      }
    }
    const geometry = new R.Geometry()
    const vertices = [],
      indices = []
    for (const [n, p] of path.entries()) {
      for (const s of [-1, 1])
        vertices.push(p.x + Math.sin(p.yaw) * s * 0.083, 0.253, p.z + Math.cos(p.yaw) * s * 0.083)
      if (n > 0) {
        const j = n * 2
        indices.push(j - 2, j - 1, j, j, j - 1, j + 1)
      }
    }
    geometry.setAttribute('position', new R.Attribute(new Float32Array(vertices), 3))
    geometry.setIndex(indices)
    const glow = new R.Mesh(geometry, new R.Flat({ color: '#fff49a', side: 'both' }))
    rails[id] = glow
    root.add(glow)
  }
  for (let i = 0; i < 14; i++) {
    const x = app.a['homeNode.x'][i],
      z = app.a['homeNode.z'][i]
    if (i < 2 || i > 11) station(x, z + (i % 2 ? 1 : -1) * 1.292, i, i % 2 ? 1 : -1)
    else if (app.a['homeRail.open'][11 + Math.floor(i / 2)]) {
      peg('#c48536', x, 0.239, z, 0.848, 0.11, 0.848)
      peg('#fbe283', x, 0.321, z, 0.453, 0.082, 0.453)
      peg(ink, x, 0.386, z, 0.148, 0.085, 0.148)
    }
  }
  for (const slot of slots.values()) {
    const mesh = new R.Instances(slot.form, slot.glow ? lit : mat, slot.rows.length)
    mesh.frustumCulled = false
    mesh.castShadow = !slot.glow
    mesh.receiveShadow = !slot.glow
    slot.rows.forEach(([m, c], i) => {
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, tone.set(c))
    })
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
    root.add(mesh)
  }
  return {
    rails,
    dispose() {
      scene.remove(root)
      root.traverse(n => {
        if (n.isInstancedMesh) n.dispose()
      })
      for (const g of Object.values(pieces)) g.dispose()
      for (const n of rails)
        if (n) {
          n.geometry.dispose()
          n.material.dispose()
        }
      field.geometry.dispose()
      field.material.dispose()
      mat.dispose()
      lit.dispose()
    },
  }
}

export function campaignYard(app, labels, select) {
  const { c, a, e, get } = app
  const renderer = new R.Renderer({
    canvas: c,
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
  })
  renderer.shadowMap.enabled = true
  const scene = new R.Scene(),
    camera = new R.Orthographic(-1, 1, 1, -1, 0.1, 165)
  const sky = new R.Hemisphere('#f8ffed', '#e6b583', 1.33),
    sun = new R.Sun('#fff1cf', 2.62)
  const clock = { value: 0 }
  sun.position.set(-14, 28, 12)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(1536)
  Object.assign(sun.shadow.camera, {
    left: -23,
    right: 23,
    bottom: -20,
    top: 20,
    near: 0.1,
    far: 69,
  })
  sun.shadow.radius = 1.96
  sun.shadow.bias = -0.0002
  sun.shadow.normalBias = 0.023
  scene.add(sky, sun, sun.target)
  const trains = liveries.map((color, id) => {
    const cars = [carriage(color, true), carriage(color), carriage(color)]
    scene.add(...cars)
    const badge = document.createElement('button')
    badge.textContent = String(id + 1)
    badge.className = 'trainTag'
    badge.style.setProperty('--coat', color)
    badge.onclick = () => select(id)
    badge.setAttribute('aria-label', 'Select train ' + (id + 1))
    labels.append(badge)
    return { cars, badge }
  })
  const marker = name => {
    const node = document.createElement('span')
    node.className = name
    labels.append(node)
    return node
  }
  const names = [0, 1, 12, 13].map(id => ({ id, node: marker('depotTag') }))
  const cross = Array.from({ length: 5 }, (_, id) => ({ id: 12 + id, node: marker('crossTag') }))
  const workTags = Array.from({ length: 4 }, () => marker('worksTag'))
  const sidings = Array.from({ length: 8 }, (_, id) => ({ id: id + 17, node: marker('loopTag') }))
  const slow = marker('slowTag')
  const m = new R.Node(),
    clouds = new R.Instances(
      R.icosahedron(0.092),
      new R.Flat({ color: '#fff8e7', transparent: true, opacity: 0.83 }),
      28,
    )
  clouds.frustumCulled = false
  scene.add(clouds)
  const point = new R.Vec3()
  let terrain = null,
    paths = [],
    last = -1,
    dirty = true,
    px = 0,
    py = 0
  function place(node, x, y, z) {
    point.set(x, y, z).project(camera)
    node.style.left = ((point.x + 1) * px) / 2 + 'px'
    node.style.top = ((1 - point.y) * py) / 2 + 'px'
  }
  function resize() {
    px = app.px
    py = app.py
    const portrait = px < py * 1.06
    const reserved = py > 410 ? 61 : py > 260 ? 46 : 32
    const usable = Math.max(1, py - reserved)
    const w = portrait
      ? Math.max(14.98, (31.2 * px) / usable)
      : Math.max(32.9, (13.43 * px) / usable)
    const h = (w * py) / px
    const shift = (h * 0.5 * reserved) / py
    camera.position.set(...(portrait ? [27, 54, 0.01] : [0.01, 46, 26]))
    camera.lookAt(0, 0, 0)
    Object.assign(camera, {
      top: h / 2 + shift,
      bottom: -h / 2 + shift,
      left: -w / 2,
      right: w / 2,
    })
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    renderer.setPixelRatio(app.ratio)
    renderer.setSize(px, py, false)
    dirty = true
  }
  function build(towns) {
    terrain?.dispose()
    const p = districts[get('homeArea')]
    sky.color.set(get('homeArea') === 4 ? '#b8b4ef' : '#fff8eb')
    sun.color.set(p[8])
    sun.intensity = get('homeArea') === 4 ? 1.97 : 2.86
    scene.background = new R.RGB(p[0])
    paths = Array.from({ length: 25 }, (_, id) => {
      if (!a['homeRail.open'][id]) return null
      const length = id > 16 ? 26 : id >= 12 ? 20 : 15
      return Array.from({ length: length + 1 }, (_, n) => {
        e.homePoint(id, n / length)
        return { x: get('homeAtX'), z: get('homeAtZ'), yaw: get('homeYaw') }
      })
    })
    terrain = scenery(app, scene, get('homeArea'), paths, clock)
    names.forEach(({ node }, i) => {
      node.textContent = towns[i]
    })
    last = -1
    dirty = true
  }
  function route(id) {
    if (!terrain) return
    const path = e.homeSelected(id)
    const selected = new Set()
    for (let j = 0; j < a['homeRoute.count'][path]; j++)
      selected.add(a['homeLeg.edge'][path * 8 + j])
    for (const [k, n] of terrain.rails.entries())
      if (n) {
        const warning = get('homeTrack') === k
        n.visible = warning || selected.has(k)
        n.material.color.set(warning ? '#f54732' : '#fff58f')
      }
    dirty = true
  }
  function draw(now) {
    if (!terrain || !px || !py) return
    const tick = get('homeTick'),
      running = get('homeStage') === 1
    if (last === tick && !dirty && !running) return
    last = tick
    dirty = false
    clock.value = tick / 60
    e.homeRender()
    for (const { node, id } of names)
      place(node, a['homeNode.x'][id], 1.24, a['homeNode.z'][id] + (id % 2 ? 1.35 : -1.35))
    for (const { node, id } of cross) {
      const path = paths[id]
      node.hidden = !path
      if (!path) continue
      const p = path[Math.floor(path.length / 2)]
      node.textContent = String.fromCharCode(65 + id - 12)
      place(node, p.x, 0.15, p.z)
    }
    for (const { node, id } of sidings) {
      const path = paths[id]
      node.hidden = !path
      if (!path) continue
      const p = path[Math.floor(path.length / 2)]
      node.textContent = 'L' + (id - 16)
      place(node, p.x, 0.183, p.z + (id % 2 ? -0.428 : 0.428))
    }
    for (const [i, node] of workTags.entries()) {
      node.hidden = i >= e.homePublished()
      if (node.hidden) continue
      const path = paths[a['homeClosure.edge'][i]],
        p = path[Math.floor(path.length * 0.5)]
      node.textContent = '× ' + a['homeClosure.start'][i] + '–' + a['homeClosure.end'][i]
      place(node, p.x, 0.37, p.z)
    }
    slow.hidden = get('homeSlow') < 0
    if (!slow.hidden) {
      const path = paths[get('homeSlow')],
        p = path[Math.floor(path.length * 0.5)]
      slow.textContent = '2t'
      place(slow, p.x, 0.34, p.z)
    }
    const positions = []
    let smoke = 0
    trains.forEach(({ cars, badge }, i) => {
      for (let j = 0; j < 3; j++) {
        const k = i * 3 + j,
          car = cars[j]
        car.visible = i < get('homeCount') && a['homeCar.shown'][k] === 1
        if (j === 0) badge.hidden = !car.visible
        if (!car.visible) continue
        const x = a['homeCar.x'][k],
          z = a['homeCar.z'][k],
          yaw = a['homeCar.yaw'][k]
        car.position.set(x, 0.22, z)
        car.rotation.y = yaw
        if (j === 0) {
          place(badge, x, 1.92, z)
          const bx = parseFloat(badge.style.left),
            by = parseFloat(badge.style.top)
          const offsets = positions.filter(p => Math.abs(p.x - bx) < 24 && Math.abs(p.y - by) < 22)
          if (offsets.length) badge.style.top = by + 26 * offsets.length + 'px'
          positions.push({ x: bx, y: by })
          for (let n = 0; n < 4; n++) {
            const l = (tick / 69 + n * 0.25) % 1
            m.position.set(
              x + 0.331 * Math.cos(yaw) - 0.617 * l,
              1.33 + l,
              z - 0.331 * Math.sin(yaw) + 0.131 * l,
            )
            m.scale.setScalar(1.02 + Math.sin(Math.PI * l) * 0.722)
            m.updateMatrix()
            clouds.setMatrixAt(smoke++, m.matrix)
          }
        }
      }
    })
    clouds.count = smoke
    clouds.instanceMatrix.needsUpdate = true
    renderer.render(scene, camera)
  }
  return {
    build,
    route,
    draw,
    resize,
    dispose() {
      terrain?.dispose()
      renderer.dispose()
    },
  }
}
