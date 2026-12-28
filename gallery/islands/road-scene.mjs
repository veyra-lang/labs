import * as T from 'three'
import { Boxes, dispose } from './boxes.mjs'
import { clamp, rng, tau } from '../paint.mjs'

const dx = [0, 1, 0, -1],
  dz = [-1, 0, 1, 0]
const abs = Math.abs,
  cos = Math.cos,
  sin = Math.sin
const ivory = '#fff3cb',
  copper = '#c57436',
  deep = '#133b39',
  timber = '#6e412b'
const scarlet = '#dc4624',
  gold = '#ffd374',
  foam = '#8affeb'
const terrain = [
  ['#487656', '#537f55', '#446f52', '#678959'],
  ['#4f8191', '#669897', '#6e969b', '#668d8f'],
  ['#987043', '#825333', '#976337', '#b37e46'],
]
const point = () => new T.Vector3()
const basic = colour => new T.MeshBasicMaterial({ color: colour })
const matte = colour => new T.MeshLambertMaterial({ color: colour })
function group(parent, x = 0, y = 0, z = 0) {
  const child = new T.Group()
  parent.add(child)
  child.position.set(x, y, z)
  return child
}
function cylinder(parent, x, y, z, r, h, colour, n = 16, base = r) {
  const mesh = new T.Mesh(new T.CylinderGeometry(r, base, h, n), matte(colour))
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}
function circle(parent, x, y, z, r, rim, colour) {
  const mesh = new T.Mesh(new T.RingGeometry(r - rim, r, 48), basic(colour))
  mesh.rotation.x = -Math.PI * 0.5
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}
function arrow(boxes, x, y, z, d, tint, w = 1) {
  const line = (u, f, width, length, angle = 0, colour = tint) => {
    boxes.add(
      x + (u * dx[(d + 1) % 4] + f * dx[d]) * w,
      y,
      z + (u * dz[(d + 1) % 4] + f * dz[d]) * w,
      width * w,
      0.085 * w,
      length * w,
      colour,
      -d * Math.PI * 0.5 + angle,
      1,
    )
  }
  line(0, -0.17, 0.19, 1.04)
  for (const s of [-1, 1]) line(0.223 * s, 0.354, 0.2, 0.74, 0.78 * s)
}

// The red direction on a vane is its outlet. A splitter's other channel
// follows the incoming flow. A curved brass scoop raises it above two tiles.
function mechanism(boxes, parent, x, y, z, kind, d, active) {
  const plate = kind === 1 ? scarlet : kind === 2 ? '#235bb3' : '#d39939'
  cylinder(parent, x, y + 0.1, z, 0.825, 0.18, timber, 12)
  cylinder(parent, x, y + 0.222, z, 0.745, 0.13, plate, 12)
  circle(parent, x, y + 0.296, z, 0.681, 0.035, active ? gold : ivory)
  if (kind === 3) {
    for (let i = 0; i < 5; i++) {
      const side = i * 0.2 - 0.4
      boxes.add(
        x + side * dx[d],
        y + 0.36 + i * i * 0.027,
        z + side * dz[d],
        d % 2 ? 0.2 : 1.04,
        0.11,
        d % 2 ? 1.04 : 0.2,
        i % 2 ? copper : ivory,
      )
    }
  } else {
    arrow(boxes, x, y + 0.349, z, d, ivory, 0.82)
    if (kind === 2)
      for (const sign of [-1, 1]) {
        const normal = (d + 1) % 4
        boxes.add(
          x + dx[normal] * sign * 0.34,
          y + 0.35,
          z + dz[normal] * sign * 0.34,
          d % 2 ? 0.12 : 0.5,
          0.082,
          d % 2 ? 0.5 : 0.12,
          ivory,
        )
      }
  }
}
function littleMill(parent, x, y, z) {
  const base = new Boxes()
  base
    .add(x, y + 0.16, z, 1.49, 0.31, 1.31, deep)
    .add(x, y + 0.77, z, 0.96, 1.09, 0.92, ivory)
    .add(x, y + 0.63, z + 0.48, 0.33, 0.62, 0.06, timber)
    .add(x, y + 1.36, z, 1.19, 0.25, 1.12, copper)
    .add(x, y + 1.62, z, 0.79, 0.38, 0.76, scarlet)
    .add(x, y + 1.92, z, 0.38, 0.32, 0.55, timber)
  base.mesh(parent)
  const axle = group(parent, x, y + 1.62, z + 0.71)
  axle.rotation.x = -0.9
  const rotor = group(axle)
  const blades = new Boxes()
  for (let d = 0; d < 4; d++) {
    const a = (d * tau) / 4
    for (let i = 0; i < 4; i++) {
      const length = 0.28 + i * 0.205
      blades.add(
        cos(a) * length,
        sin(a) * length,
        0,
        0.225,
        0.17 + 0.046 * i,
        0.115,
        i === 2 ? scarlet : ivory,
        a,
      )
    }
    blades.add(
      0.6 * cos(a) - 0.157 * sin(a),
      0.6 * sin(a) + 0.157 * cos(a),
      0.058,
      0.91,
      0.047,
      0.05,
      timber,
      a,
    )
  }
  blades.add(0, 0, 0.12, 0.32, 0.32, 0.22, copper).add(0, 0, 0.26, 0.18, 0.18, 0.08, gold)
  blades.mesh(rotor, true, false)
  return rotor
}
function sprouts(parent, x, y, z) {
  const flowers = group(parent, x, y, z),
    stems = new Boxes()
  stems.add(0, 0.08, 0, 1.72, 0.18, 1.72, timber)
  for (const s of [-1, 1]) {
    stems.add(0.8 * s, 0.21, 0, 0.15, 0.22, 1.72, copper)
    stems.add(0, 0.21, 0.8 * s, 1.65, 0.22, 0.15, copper)
  }
  const buds = group(flowers, 0, 0.34, 0),
    petals = new Boxes()
  for (let i = 0; i < 5; i++) {
    const a = (i / 4) * tau,
      r = i < 4 ? 0.53 : 0
    const px = sin(a) * r,
      pz = cos(a) * r,
      h = i === 4 ? 0.85 : 0.57
    stems
      .add(px, 0.34, pz, 0.085, h, 0.085, '#54822d')
      .add(px + 0.09, 0.42, pz, 0.33, 0.12, 0.18, '#8dc851', 0.32)
    for (let q = 0; q < 4; q++) {
      petals.add(
        px + dx[q] * 0.167,
        h - 0.06,
        pz + dz[q] * 0.167,
        0.203,
        0.16,
        0.203,
        i === 4 ? '#ff8140' : i % 2 ? '#ffb8a7' : ivory,
      )
    }
    petals.add(px, h, pz, 0.21, 0.19, 0.21, gold)
  }
  stems.mesh(flowers)
  petals.mesh(buds, true, false)
  return buds
}
function launcher(parent, x, y, z, d) {
  const plane = group(parent, x, y, z)
  plane.rotation.y = (-d * Math.PI) / 2
  const base = new Boxes()
  for (let i = 0; i < 7; i++) {
    base.add(
      0,
      0.15 + 0.019 * i * i,
      0.66 - i * 0.215,
      1.53,
      0.1,
      0.225,
      i === 5 ? scarlet : '#eeb874',
    )
    for (const s of [-1, 1])
      base.add(0.75 * s, 0.25 + 0.019 * i * i, 0.66 - i * 0.215, 0.11, 0.13, 0.225, ivory)
  }
  for (const s of [-1, 1])
    base
      .add(0.82 * s, 0.75, -0.53, 0.066, 1.5, 0.06, timber)
      .add(0.82 * s, 1.41, -0.36, 0.06, 0.36, 0.4, scarlet)
      .add(0.82 * s, 1.56, -0.39, 0.075, 0.05, 0.36, ivory)
  base.mesh(plane)
}
function blower(parent, x, y, z, d) {
  const unit = group(parent, x, y, z)
  unit.rotation.y = -d * Math.PI * 0.5
  const casing = new Boxes()
  for (const s of [-1, 1])
    casing
      .add(0.65 * s, 0.59, 0, 0.18, 1.12, 1.34, deep)
      .add(0.65 * s, 1.14, 0, 0.23, 0.09, 1.43, copper)
      .add(0.64 * s, 0.26, -0.64, 0.23, 0.24, 0.14, ivory)
  for (let i = 0; i < 6; i++)
    casing.add(0, 0.81, 0.62 - i * 0.175, 1.2, 0.22, 0.1, i % 2 ? deep : '#86b9ae', 0.3, 0)
  arrow(casing, 0, 1.18, 0, 0, foam, 0.72)
  casing.mesh(unit)
}
function mosaic(parent, app) {
  const { a, get } = app
  const stage = get('islandNo'),
    floor = a['port.y'][stage] + 1
  const cx = a['port.x'][stage] + 1,
    cz = a['port.z'][stage] + 1
  const deck = new Boxes(),
    bits = new Boxes(),
    lights = new Boxes()
  const rand = rng(get('worldSeed') + stage * 457)
  let sails, buds
  const tileX = i => cx + 2 * ((i % 7) - 3)
  const tileZ = i => cz + 2 * (((i / 7) | 0) - 3)
  for (let i = 0; i < 49; i++) {
    const x = tileX(i),
      z = tileZ(i),
      fixed = a['yard.fixture'][i],
      d = a['yard.heading'][i]
    const kind = a['yard.tool'][i],
      pressure = a['yard.pressure'][i]
    if (fixed === 5) continue
    const fill = terrain[stage][Math.floor(rand() * 4)]
    deck.add(x, floor + 0.015, z, 1.955, 0.09, 1.955, pressure >= 16 ? '#236864' : fill)
    if (fixed === 0 && !kind) {
      for (const s of [-1, 1])
        for (const u of [-1, 1])
          deck.add(
            x + s * 0.8,
            floor + 0.067,
            z + u * 0.8,
            0.087,
            0.027,
            0.087,
            pressure ? foam : '#c3ae6e',
          )
      if (!pressure) deck.add(x, floor + 0.063, z, 0.113, 0.033, 0.113, '#9baf77', Math.PI / 4, 1)
    }
    if (fixed === 1) blower(parent, x, floor, z, d)
    if (fixed === 2) sails = littleMill(parent, x, floor, z)
    if (fixed === 3) buds = sprouts(parent, x, floor, z)
    if (fixed === 4) launcher(parent, x, floor, z, stage === 0 ? 0 : stage === 1 ? 2 : 3)
    if (fixed >= 2 && fixed <= 4)
      circle(parent, x, floor + 0.087, z, 0.94, 0.06, pressure >= 16 ? foam : '#ffde88')
    if (kind) mechanism(bits, parent, x, floor, z, kind, d, pressure > 0)
  }
  for (let i = -7; i <= 7; i++) {
    for (const s of [-1, 1]) {
      deck.add(cx + s * 7.14, floor + 0.1, cz + i, 0.26, 0.23, 0.96, i % 4 ? timber : copper)
      deck.add(cx + i, floor + 0.1, cz + s * 7.14, 0.96, 0.23, 0.26, i % 4 ? timber : copper)
    }
    if (i === -7 || i === 7)
      for (const s of [-1, 1]) {
        bits.add(cx + s * 7.15, floor + 0.28, cz + i, 0.42, 0.68, 0.42, deep)
        lights.add(cx + s * 7.15, floor + 0.68, cz + i, 0.31, 0.25, 0.31, '#ffecaa')
        bits.add(cx + s * 7.15, floor + 0.84, cz + i, 0.42, 0.096, 0.42, copper)
      }
  }
  deck.mesh(parent)
  bits.mesh(parent, true, false)
  lights.mesh(parent, false, false)

  // Each emitted directed edge is an independent stream, including the
  // stopped edges. Its pressure controls both density and apparent speed.
  const streams = []
  for (let j = 0; j < get('jets'); j++) {
    const i = a['jet.cell'][j],
      d = a['jet.heading'][j],
      blocked = a['jet.stop'][j]
    streams.push({
      x: tileX(i),
      z: tileZ(i),
      d,
      blocked,
      rise: a['jet.rise'][j],
      delay: a['jet.age'][j],
      weight: a['jet.force'][j] * 0.01,
      first: i === get('inlet'),
    })
  }
  const sparks = particles(parent, streams.length * 20 + 28)
  const flowerDelay = a['yard.delay'][get('flowerSite')]
  const millDelay = a['yard.delay'][get('millSite')]
  const hover = new Boxes()
  for (const sign of [-1, 1])
    for (const across of [-1, 1]) {
      hover.add(0.88 * sign, 0.2, 0.68 * across, 0.062, 0.07, 0.45, ivory)
      hover.add(0.68 * sign, 0.2, 0.88 * across, 0.45, 0.07, 0.062, ivory)
    }
  const outline = hover.mesh(parent, false, false)
  outline.material.depthTest = false
  outline.renderOrder = 14
  const hint = circle(parent, 0, 0.15, 0, 0.89, 0.036, gold)
  hint.material.depthTest = false
  hint.renderOrder = 15
  const hit = get('blockedAt')
  return (time, index) => {
    const phase = get('flowClock') * 6
    const alive = get('nectar') >= 16 ? clamp((phase - flowerDelay) * 0.24) : 0
    buds.scale.setScalar(0.19 + 0.81 * alive)
    buds.rotation.y = 0.12 * sin(time * 1.9)
    if (get('pump') >= 16 && phase >= millDelay) sails.rotation.z = 0.31 - time * 1.73
    outline.visible = index >= 0
    if (index >= 0) outline.position.set(tileX(index), floor, tileZ(index))
    hint.visible = hit >= 0 && a['yard.tool'][hit] === 1 && get('voyage') === 1
    if (hint.visible) {
      hint.position.set(tileX(hit), floor + 0.48, tileZ(hit))
      hint.scale.setScalar(0.93 + 0.08 * sin(time * 4))
    }
    sparks.begin()
    for (const stream of streams) {
      const { x, z, d, delay, weight, blocked, rise, first } = stream
      if (delay > phase) continue
      const count = Math.floor(4 + weight * 8)
      for (let j = 0; j < count; j++) {
        const s = (time * (1.1 + weight) + j / count) % 1
        if (phase < delay + s) continue
        const l = s * (blocked === 1 ? 0.93 : 2)
        const side = sin(j * 26.7 + time * 3) * (0.09 + weight * 0.115)
        const y =
          floor +
          0.61 +
          0.095 * cos(j * 22 + time * 4) +
          (rise === 2 ? 2.89 * Math.min(1, s * 1.45) : rise === 1 ? 2.89 * (1 - s * s) : 0) +
          (first ? 0.45 * (1 - s) : 0)
        const r = j % 3 === 0 ? 0.104 : 0.054
        sparks.dot(
          x + dx[d] * l - dz[d] * side,
          y,
          z + dz[d] * l + dx[d] * side,
          r,
          r,
          j % 3 === 0 ? 0.16 : 0.38,
          (-d * tau) / 4,
          weight > 0.42 ? (j % 3 === 0 ? ivory : '#81ffec') : gold,
        )
      }
      if (blocked) {
        const dist = blocked === 1 ? 0.91 : 1.87
        for (let j = 0; j < 8; j++) {
          const life = (j * 0.125 + time * 0.97) % 1,
            s = sin(j * 9 + time) * life * 0.57
          sparks.dot(
            x + dx[d] * dist - dz[d] * s,
            floor + 0.59 + life * 1.42,
            z + dz[d] * dist + dx[d] * s,
            0.095,
            0.08,
            0.134,
            j + life * 5,
            j % 2 ? '#ff9042' : gold,
          )
        }
      }
    }
    sparks.end()
  }
}

function particles(parent, capacity) {
  const geometry = new T.BoxGeometry()
  const mesh = new T.InstancedMesh(geometry, new T.MeshBasicMaterial(), capacity)
  mesh.frustumCulled = false
  const transform = new T.Matrix4(),
    axis = point(),
    color = new T.Color()
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(mesh)
  let n = 0
  return {
    begin() {
      n = 0
    },
    dot(x, y, z, w, h, d, angle, tint) {
      if (n >= capacity) return
      transform
        .makeRotationY(angle)
        .scale(axis.set(w, h, d))
        .setPosition(x, y, z)
      mesh.setMatrixAt(n, transform)
      mesh.setColorAt(n++, color.set(tint))
    },
    end() {
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    },
  }
}

// The pilot faces local -Z. Spar, stitched wing, gondola, pilot and scarf
// use separate pivots, so steering can change the bank and the wing flex.
function makeGlider(parent) {
  const rig = group(parent),
    hull = new Boxes()
  hull
    .add(0, -0.17, 0, 0.51, 0.28, 2.1, timber)
    .add(0, -0.11, -0.98, 0.37, 0.31, 0.53, scarlet)
    .add(0, -0.12, -1.3, 0.25, 0.23, 0.16, gold)
    .add(0, 0.15, 1.08, 0.12, 0.67, 0.68, scarlet)
    .add(0, 0.35, 1.18, 0.13, 0.105, 0.48, ivory)
    .add(0, 0.035, 1.05, 1.58, 0.075, 0.42, ivory)
  for (const s of [-1, 1]) {
    hull.add(s * 0.32, 0.14, -0.12, 0.18, 0.16, 0.75, '#794738')
    hull.add(s * 0.24, 0.18, 0.02, 0.08, 0.91, 0.08, timber, s * 0.41)
    hull.add(s * 0.28, -0.38, 0, 0.08, 0.35, 0.08, copper)
    hull.add(s * 0.28, -0.52, 0, 0.18, 0.18, 0.24, deep)
    hull.add(s * 0.52, 0.06, 0.22, 0.07, 0.06, 1.44, '#4e372d')
    hull.add(s * 0.71, 0.04, 1.06, 0.14, 0.08, 0.44, scarlet)
  }
  hull
    .add(0, 0.15, 0.13, 0.52, 0.52, 0.46, '#237879')
    .add(0, 0.4, 0.09, 0.58, 0.14, 0.5, scarlet)
    .add(0, 0.69, 0.08, 0.57, 0.53, 0.52, '#793e29')
    .add(0, 0.76, 0.1, 0.61, 0.077, 0.55, '#efaa52')
    .add(0, 0.94, 0.06, 0.43, 0.105, 0.39, '#9b5531')
    .add(0, 0.67, -0.17, 0.48, 0.22, 0.1, '#e7b281')
  for (const s of [-1, 1]) {
    hull.add(0.3 * s, 0.66, 0.05, 0.106, 0.23, 0.24, '#593427')
    hull.add(0.143 * s, 0.76, -0.22, 0.25, 0.22, 0.11, gold)
    hull.add(0.143 * s, 0.76, -0.29, 0.17, 0.15, 0.06, '#26677b')
  }
  hull.mesh(rig, true, false)
  const wings = []
  for (const sign of [-1, 1]) {
    const wing = group(rig, sign * 0.15, 0.22, -0.32)
    const sail = new Boxes()
    for (let i = 0; i < 13; i++) {
      const len = 1.37 - 0.049 * i,
        z = 0.022 * i + 0.002 * i * i
      const x = sign * (i + 0.5) * 0.177,
        y = 0.005 * i * i * 0.31
      sail
        .add(x, y, z, 0.181, 0.07, len, i === 3 || i >= 11 ? scarlet : ivory)
        .add(x, y + 0.019, z - len / 2, 0.18, 0.095, 0.075, timber)
        .add(x, y + 0.016, z + len / 2, 0.18, 0.089, 0.092, scarlet)
      if (i % 3 === 0) sail.add(x, y + 0.05, z, 0.032, 0.049, len, copper)
    }
    sail.add(sign * 1.1, -0.024, -0.19, 2.18, 0.075, 0.077, '#81502e')
    sail.mesh(wing, true, false)
    wings.push(wing)
  }
  const tails = []
  for (let i = 0; i < 11; i++) {
    const block = new Boxes().add(0, 0, 0, 0.17, 0.038, 0.18, i > 8 ? '#faac36' : scarlet)
    tails.push(block.mesh(rig, false, false))
  }
  return {
    rig,
    animate(time, bank, slow) {
      for (let i = 0; i < tails.length; i++) {
        const a = i / 10
        const tail = tails[i]
        tail.position.set(
          0.13 + a * (sin(time * 10 - i * 0.49) * 0.16 + bank * 0.5),
          0.45 + a * 0.26 + sin(time * 9 - i * 0.55) * a * 0.14,
          0.38 + i * 0.144,
        )
        tail.rotation.x = cos(time * 9 - i * 0.55) * 0.32
      }
      for (let i = 0; i < 2; i++) {
        const sign = i === 0 ? -1 : 1
        wings[i].rotation.z =
          sign * (0.095 + sin(time * 5.7) * 0.025 + (slow ? 0.12 : 0)) - bank * 0.18
        wings[i].rotation.x = bank * 0.17 * sign
      }
    },
  }
}
function gate(parent, x, y, z, n, direction) {
  const goal = group(parent, x, y, z)
  goal.lookAt(x + direction.x, y + direction.y, z + direction.z)
  const metal = new T.Mesh(new T.TorusGeometry(1.72, 0.058, 7, 48), basic('#ffe87b'))
  goal.add(metal)
  const bars = new Boxes()
  for (let i = 0; i < 18; i++) {
    const a = (i * tau) / 18
    bars.add(
      1.84 * cos(a),
      1.84 * sin(a),
      0,
      0.19,
      0.07,
      0.11,
      i % 3 === 0 ? '#ec5a24' : '#fff8bc',
      a,
    )
  }
  bars.mesh(goal, false, false)
  const centre = group(goal)
  const seed = new T.Mesh(new T.OctahedronGeometry(0.44), matte('#ff921b'))
  centre.add(seed)
  const petals = new Boxes()
  for (let i = 0; i < 6; i++) {
    const a = (i * tau) / 6
    petals.add(0.56 * cos(a), 0.56 * sin(a), 0, 0.48, 0.25, 0.17, i % 2 ? ivory : gold, a)
  }
  petals.mesh(centre, false, false)
  const disk = new T.Mesh(
    new T.CircleGeometry(1.67, 36),
    new T.MeshBasicMaterial({
      color: 0xffce33,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
  )
  goal.add(disk)
  return (time, collected) => {
    const hit = collected & (1 << n)
    goal.visible = !hit
    if (!hit) {
      centre.rotation.z = time * 1.3 + n
      metal.rotation.z = -time
      centre.position.y = sin(time * 2.7 + n) * 0.115
      seed.rotation.y = time * 2.5
      disk.material.opacity = 0.13 + 0.072 * sin(time * 4)
    }
  }
}

function highway(parent, app) {
  const { a, get } = app
  const road = group(parent)
  const dots = particles(road, 690)
  const gates = []
  const x = a['weatherLine.x'],
    y = a['weatherLine.y'],
    z = a['weatherLine.z']
  const tangent = i =>
    new T.Vector3(x[i + 2] - x[i - 2], y[i + 2] - y[i - 2], z[i + 2] - z[i - 2]).normalize()
  for (let k = 0; k < 3; k++) {
    const i = a['petal.step'][k]
    gates.push(gate(road, a['petal.x'][k], a['petal.y'][k], a['petal.z'][k], k, tangent(i)))
  }
  const alongX = get('alongX'),
    alongZ = get('alongZ')
  const random = rng(14105)
  const motes = Array.from({ length: 400 }, () => [
    random() * 128,
    (random() - 0.5) * 8,
    random(),
    random() * tau,
  ])
  for (const side of [-1, 1]) {
    const points = []
    for (let i = 0; i <= 128; i += 2) {
      const offset = side * a['weatherLine.width'][i]
      points.push(new T.Vector3(x[i] - alongZ * offset, y[i] - 0.88, z[i] + alongX * offset))
    }
    const geo = new T.TubeGeometry(new T.CatmullRomCurve3(points), 128, 0.039, 4, false)
    const line = new T.Mesh(
      geo,
      new T.MeshBasicMaterial({
        color: '#fff8ca',
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
      }),
    )
    road.add(line)
  }
  const seed = group(road)
  new Boxes()
    .add(0, 0, 0, 0.4, 0.4, 0.4, gold)
    .add(0.12, 0.28, 0, 0.51, 0.145, 0.16, ivory, 0.62)
    .add(-0.23, 0.245, 0, 0.48, 0.145, 0.16, foam, -0.48)
    .mesh(seed, false, false)
  return (time, probe) => {
    road.visible = probe >= 0 || get('voyage') >= 2
    if (!road.visible) return
    seed.visible = probe >= 0
    if (seed.visible) {
      const index = Math.min(127, probe | 0),
        mix = probe - index
      seed.position.set(
        x[index] * (1 - mix) + x[index + 1] * mix,
        y[index] * (1 - mix) + y[index + 1] * mix,
        z[index] * (1 - mix) + z[index + 1] * mix,
      )
      seed.rotation.y = time * 6
    }
    const got = get('pollen')
    for (const animate of gates) animate(time, got)
    dots.begin()
    for (const [phase, side, random, angle] of motes) {
      const k = (phase + time * (4 + random * 13)) % 128
      const i = k | 0,
        t = k - i
      const u = side + 0.21 * cos(angle + time * 1.7)
      const sx = x[i] + (x[i + 1] - x[i]) * t - alongZ * u,
        sz = z[i] + (z[i + 1] - z[i]) * t + alongX * u
      const sy = y[i] + (y[i + 1] - y[i]) * t - 0.95 + sin(angle + time * 2) * 0.24
      const scale = random * 0.045 + 0.016
      dots.dot(
        sx,
        sy,
        sz,
        scale,
        scale,
        scale * (3 + random * 7),
        Math.atan2(x[i + 1] - x[i], z[i + 1] - z[i]),
        random > 0.84 ? '#ffcf60' : random > 0.38 ? '#fffadf' : foam,
      )
    }
    dots.end()
  }
}

export function roadStage(scene, camera, app) {
  const { get, a } = app
  const base = group(scene),
    stage = group(base)
  const plane = makeGlider(base)
  const ray = new T.Raycaster(),
    mouse = new T.Vector2(),
    floor = new T.Plane(new T.Vector3(0, 1, 0), 0)
  const hit = point(),
    origin = point(),
    center = point(),
    target = point(),
    eye = point(),
    ahead = point()
  let generation = -1,
    drawTiles,
    drawLane
  let cx = 0,
    cz = 0,
    level = 0
  const x = a['weatherLine.x'],
    y = a['weatherLine.y'],
    z = a['weatherLine.z']
  const lastPos = point()
  let selected = -1
  function reset() {
    generation = get('circuit')
    const n = get('islandNo')
    cx = a['port.x'][n] + 1
    cz = a['port.z'][n] + 1
    level = a['port.y'][n] + 1
    floor.constant = -(level + 0.11)
    dispose(stage)
    drawTiles = mosaic(stage, app)
    drawLane = highway(stage, app)
  }
  function yardCamera() {
    const phone = app.phone
    const tilt = phone ? 0.48 : 0.565
    camera.fov = phone ? 34 : 37
    const tangent = Math.tan((camera.fov * Math.PI) / 360)
    const horizontal = phone ? 0.945 : app.px < 960 ? 0.78 : 0.67
    const vertical = app.py < 530 ? 0.69 : phone ? 0.58 : 0.742
    const dist =
      Math.max(7 / (camera.aspect * horizontal), (7 * cos(tilt)) / vertical) / tangent +
      7 * sin(tilt)
    const bias = app.py < 530 ? 0 : phone ? 0.58 : 0.34
    center.set(cx, level, cz + bias)
    camera.position.copy(center)
    camera.position.y += cos(tilt) * dist
    camera.position.z += sin(tilt) * dist
    camera.lookAt(center)
  }
  function glideCamera(time, probe) {
    const i = probe >= 0 ? Math.min(127, probe | 0) : get('sampleIndex')
    const aheadIndex = Math.min(128, i + 13),
      start = Math.max(0, i - 5)
    ahead
      .set(x[aheadIndex] - x[start], y[aheadIndex] - y[start], z[aheadIndex] - z[start])
      .normalize()
    const bank = clamp(-get('slip') * 0.05 - get('rudder') * 0.21, -0.57, 0.57)
    lastPos.set(get('pilotX'), get('pilotY'), get('pilotZ'))
    plane.rig.position.copy(lastPos)
    plane.rig.rotation.order = 'YXZ'
    plane.rig.rotation.y = Math.atan2(-ahead.x, -ahead.z)
    plane.rig.rotation.x = Math.atan2(get('climb'), Math.max(3, get('flightSpeed'))) * 0.72
    plane.rig.rotation.z = bank
    plane.animate(time, bank, get('brake'))
    origin.set(x[i], y[i], z[i])
    if (probe < 0) origin.lerp(lastPos, app.phone ? 0.92 : 0.62)
    eye.copy(origin).addScaledVector(ahead, app.phone ? -8.1 : -6.15)
    eye.y += app.phone ? 3.4 : 2.55
    // Keep the chase camera above the launch island when the stream rises.
    eye.y = Math.max(eye.y, level + 2.6 - Math.min(i * 0.21, 24))
    target.copy(origin).addScaledVector(ahead, 7.8)
    target.y += 0.44
    camera.position.copy(eye)
    camera.fov = app.phone ? 79 : 64
    camera.lookAt(target)
  }
  function draw(time) {
    base.visible = true
    if (get('circuit') !== generation) reset()
    const phase = get('voyage'),
      probe = get('seedProbe')
    const airborne = phase !== 1 || probe >= 0
    const t = phase === 2 ? get('flightTime') : time
    plane.rig.visible = phase !== 1
    if (airborne) glideCamera(t, probe)
    else yardCamera()
    drawTiles(time, airborne ? -1 : selected)
    drawLane(t, probe)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    return airborne ? origin : center
  }
  function tileAt(p) {
    mouse.set((p.x / app.w) * 2 - 1, 1 - (p.y / app.h) * 2)
    ray.setFromCamera(mouse, camera)
    if (!ray.ray.intersectPlane(floor, hit)) return -1
    const x = Math.floor((hit.x - cx + 7) / 2),
      z = Math.floor((hit.z - cz + 7) / 2)
    return x >= 0 && x < 7 && z >= 0 && z < 7 ? z * 7 + x : -1
  }
  function position(i) {
    const projected = hit
      .set(cx + 2 * ((i % 7) - 3), level + 0.11, cz + 2 * (((i / 7) | 0) - 3))
      .project(camera)
    return { x: (projected.x + 1) * app.px * 0.5, y: (1 - projected.y) * app.py * 0.5 }
  }
  return {
    draw,
    hide() {
      base.visible = false
    },
    tileAt,
    position,
    highlight(index) {
      selected = index
    },
  }
}
