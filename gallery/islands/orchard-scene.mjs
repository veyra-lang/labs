import * as R from '../../packages/engine/render/index.mjs'
import { Boxes, dispose } from './boxes.mjs'
import { atlas } from './atlas.mjs'
import { emblem, panorama, routeColors } from './atlas-art.mjs'

const ink = '#173a3e',
  bronze = '#915039',
  clay = '#cc7945',
  honey = '#ffb128',
  sun = '#ffdf62'
const paper = '#fff6d0',
  water = '#61ffe3',
  leaf = '#459260',
  rose = '#ff6452'
const turn = Math.PI * 2
const sides = [-1, 1]
const palettes = [
  ['#ff6748', '#ffab30', '#ffddb3'],
  ['#5959bb', '#37b5e3', '#e5ebff'],
  ['#dd424b', '#ff9762', '#ffe097'],
  ['#8750ba', '#59e2c7', '#dbfaff'],
]
function group(parent, x = 0, y = 0, z = 0) {
  const node = new R.Group()
  node.position.set(x, y, z)
  parent.add(node)
  return node
}
function flower(b, x, y, z, n, size = 1) {
  const c = palettes[n % 4]
  b.add(x, y + 0.45 * size, z, 0.08 * size, 0.9 * size, 0.085 * size, leaf)
  for (const s of sides)
    b.add(
      x + s * 0.15 * size,
      y + 0.38 * size,
      z,
      0.32 * size,
      0.14 * size,
      0.13 * size,
      '#84bc53',
      s * 0.49,
    )
  for (let i = 0; i < 8; i++) {
    const a = (turn * i) / 8
    b.add(
      x + Math.cos(a) * 0.265 * size,
      y + (0.97 + Math.sin(a) * 0.265) * size,
      z,
      0.31 * size,
      0.21 * size,
      0.16 * size,
      c[i % 3 === 0 ? 1 : 0],
      a,
    )
  }
  b.add(x, y + 0.98 * size, z, 0.33 * size, 0.34 * size, 0.22 * size, sun)
}
function farm(root, n) {
  const b = new Boxes(),
    c = palettes[n]
  for (const side of sides) {
    for (let i = 0; i < 13; i++) {
      const x = side * (4.17 + ((i * 37) % 8) * 0.385)
      const z = 1.53 + ((i * 7) % 13) * 0.38
      flower(b, x, 0, z, n + (i % 3), 0.64 + ((i * 3) % 8) * 0.084)
    }
    for (let k = 0; k < 8; k++) {
      const x = side * (1.09 + (k % 2) * 0.24)
      b.add(x, 0.026, -2.62 - k * 0.64, 0.21, 0.052, 0.44, c[2])
    }
    b.add(side * 2.7, 0.061, -6.8, 0.26, 0.12, 3, bronze)
    b.add(side * 2.7, 0.156, -6.8, 0.22, 0.11, 3, paper)
    b.add(side * 2.68, 1.4, -7.7, 0.14, 2.8, 0.14, ink)
    b.add(side * 2.68, 2.91, -7.7, 0.29, 0.29, 0.29, sun)
    for (let k = 0; k < 4; k++)
      b.add(
        side * (2.68 + 0.21 * k),
        2.6 - k * 0.034,
        -7.7,
        0.24,
        0.68 - k * 0.12,
        0.16,
        k % 2 ? paper : c[0],
      )
    for (let t = 0; t < 3; t++) {
      const x = side * (5.78 + t * 0.64)
      const z = -2.51 - t * 1.14
      b.add(x, 0.91, z, 0.89, 1.79, 0.83, bronze)
      b.add(x, 1.79, z, 1.06, 0.22, 1.16, c[1])
      b.add(x, 1.1, z, 0.91, 0.11, 0.86, honey)
      b.add(x, 2.01, z, 0.74, 0.34, 0.69, leaf)
      flower(b, x, 2.03, z, n, 1.21)
    }
  }
  for (let i = 0; i < 8; i++)
    b.add(0, 0.042, -4.75 - 0.42 * i, 5.2, 0.09, 0.38, i % 2 ? clay : '#d99052')
  // An outlying wind tower marks the destination even in fog.
  for (const side of sides) {
    b.add(side * 7.7, 3.21, -8.1, 0.37, 6.42, 0.37, ink)
    for (let j = 0; j < 5; j++) b.add(side * 7.7, 3.6 + j * 0.61, -8.1, 0.43, 0.28, 0.44, paper)
    b.add(side * 7.7, 6.92, -8.1, 1.73, 1.28, 1.46, c[1])
    b.add(side * 7.7, 6.91, -8.1, 1.94, 0.37, 1.72, paper)
    b.add(side * 7.7, 7.66, -8.1, 1.98, 0.28, 1.83, c[0])
    b.add(side * 7.7, 7.98, -8.1, 1.41, 0.4, 1.56, bronze)
    b.add(side * 7.7, 8.52, -8.1, 0.72, 0.74, 0.68, honey)
  }
  b.mesh(root, true, true)
}
function frameGear(parent, x, y, side, color) {
  const lock = group(parent, x, y, 0),
    b = new Boxes()
  b.add(0, 0, 0, 0.49, 0.5, 0.49, bronze)
  for (let i = 0; i < 6; i++) {
    const phi = (turn * i) / 6
    b.add(
      Math.cos(phi) * 0.56,
      Math.sin(phi) * 0.56,
      0,
      0.73,
      0.29,
      0.21,
      i % 2 ? color : paper,
      phi - 0.31,
    )
  }
  b.add(0, 0, 0.31, 0.32, 0.32, 0.28, honey, Math.PI * 0.25)
  b.mesh(lock)
  return { lock, side }
}
function skiff(parent) {
  const hull = group(parent)
  const b = new Boxes(),
    wings = []
  b.add(0, 0, 0, 1.11, 0.52, 1.86, ink)
  b.add(0, -0.17, 0.04, 1.23, 0.27, 1.7, honey)
  b.add(0, -0.27, 0.05, 0.97, 0.18, 1.42, bronze)
  b.add(0, 0.19, 0.04, 1.16, 0.19, 2.0, clay)
  b.add(0, 0.16, 0.71, 0.87, 0.41, 0.69, honey)
  b.add(0, 0.04, 0.86, 0.89, 0.34, 0.24, ink)
  b.add(0, 0.11, 1.06, 0.49, 0.28, 0.39, honey)
  b.add(0, 0.12, 1.25, 0.25, 0.16, 0.2, ink)
  // The courier, a plum scarf trailing above the striped tail.
  b.add(0, 0.45, -0.21, 0.66, 0.48, 0.56, '#18586e')
  b.add(0, 0.77, -0.27, 0.71, 0.66, 0.68, '#b46637')
  b.add(0, 1.08, -0.28, 0.88, 0.34, 0.79, honey)
  b.add(0, 1.32, -0.28, 0.68, 0.15, 0.65, sun)
  b.add(0, 0.68, -0.22, 0.84, 0.17, 0.81, rose)
  b.add(0.15, 0.83, 0.44, 0.28, 0.11, 0.81, '#e53f48', -0.21, 0)
  b.add(0.21, 0.93, 0.91, 0.19, 0.09, 0.43, '#ff7461', 0.16, 0)
  for (const side of sides) {
    b.add(side * 0.418, 0.94, -0.22, 0.19, 0.33, 0.31, ink)
    b.add(side * 0.458, 0.94, -0.22, 0.16, 0.2, 0.17, water)
    b.add(side * 0.307, 1.51, -0.26, 0.064, 0.43, 0.067, ink, -side * 0.41)
    b.add(side * 0.39, 1.712, -0.26, 0.146, 0.15, 0.15, rose)
    b.add(side * 0.49, 0.475, -0.32, 0.23, 0.22, 0.59, paper)
    b.add(side * 0.5, 0.34, -0.67, 0.26, 0.35, 0.27, bronze)
    const wing = group(hull, 0.48 * side, 0.17, -0.33)
    const a = new Boxes()
    for (let k = 0; k < 7; k++) {
      const x = (0.148 + k * 0.283) * side,
        d = 1.25 - k * 0.096,
        z = 0.077 * k
      a.add(x, 0.0, z, 0.3, 0.085, d, k === 5 ? rose : k === 6 ? honey : paper)
      a.add(x, 0.0, z - d * 0.5, 0.31, 0.123, 0.12, k === 6 ? rose : clay)
      a.add(x, 0.006, z + d * 0.5, 0.3, 0.079, 0.095, bronze)
    }
    a.add(0.46 * side, 0.21, -0.19, 1.15, 0.064, 0.082, honey, -side * 0.396)
    a.add(1.33 * side, 0.058, 0.32, 0.12, 0.099, 0.95, ink)
    a.mesh(wing, true, false)
    wings.push(wing)
  }
  b.mesh(hull, true, false)
  return { hull, wings }
}
function wreath(root, rare, task = 0) {
  const groupNode = group(root),
    rim = new Boxes(),
    light = new Boxes()
  for (let j = 0; j < 20; j++) {
    const angle = (j * turn) / 20
    const x = Math.cos(angle),
      y = Math.sin(angle)
    rim.add(x * 1.37, y * 1.37, 0, 0.187, 0.47, 0.23, j % 2 ? bronze : ink, angle)
    light.add(
      x * 1.24,
      y * 1.24,
      0.088,
      0.157,
      0.41,
      0.16,
      rare ? sun : task ? routeColors(task) : water,
      angle,
    )
    if (j % 2 === 0)
      rim.add(
        x * 1.56,
        y * 1.56,
        0,
        0.36,
        0.25,
        0.22,
        j % 4 ? (rare ? golden : paper) : rare ? rose : '#169c97',
        angle,
      )
  }
  if (task) emblem(light, task)
  rim.mesh(groupNode, true, false)
  light.mesh(groupNode, false, false)
  const bud = group(groupNode),
    core = new Boxes()
  core.add(0, 0, 0, 0.61, 0.61, 0.5, rare ? golden : task ? routeColors(task) : honey, 0.785)
  core.add(0, 0, 0.261, 0.34, 0.34, 0.17, paper, 0.785)
  if (rare) {
    for (const s of sides) core.add(0.5 * s, 0.1, 0, 0.46, 0.23, 0.2, sun, s * 0.34)
    core.add(0, 0.41, 0, 0.28, 0.27, 0.15, rose, 0.785)
  }
  core.mesh(bud, false, false)
  return { groupNode, bud }
}
const golden = '#ff8a24'
function bloom(parent) {
  const roost = group(parent),
    spire = new Boxes(),
    pollen = new Boxes(),
    dew = new Boxes()
  spire.add(0, 2.52, 0, 0.39, 5.04, 0.39, leaf)
  for (const s of sides) {
    spire.add(s * 0.92, 2.03, 0, 2.07, 0.42, 0.64, '#98c941', s * 0.49)
    spire.add(s * 1.72, 2.56, 0, 0.83, 0.3, 0.63, leaf, s * 0.67)
  }
  for (let i = 0; i < 16; i++) {
    const a = (turn * i) / 16,
      x = Math.cos(a),
      y = Math.sin(a)
    spire.add(x * 1.5, 5.16 + y * 1.5, 0, 1.71, 0.56, 0.47, i % 2 ? rose : honey, a)
    pollen.add(x * 1.91, 5.16 + y * 1.91, 0.261, 0.54, 0.24, 0.14, sun, a)
    dew.add(x * 3.1, y * 3.1, (i % 3) * 0.43, 0.14, 0.14, 0.14, i % 3 ? water : sun, a)
  }
  spire.add(0, 5.16, 0.33, 1.67, 1.67, 0.63, ink, 0.785)
  spire.add(0, 5.16, 0.44, 1.62, 1.62, 0.64, bronze)
  pollen.add(0, 5.16, 0.84, 1.04, 1.04, 0.18, sun, 0.785)
  for (const s of sides) pollen.add(0.79 * s, 5.4, 0.84, 0.61, 0.35, 0.17, paper, s * 0.4)
  spire.mesh(roost, true, false)
  pollen.mesh(roost, false, false)
  const aura = dew.mesh(roost, false, false)
  aura.position.y = 5.16
  return { roost, aura }
}
export function orchardScene(app, view) {
  const { a, e, get } = app
  const root = group(view.scene),
    court = group(root),
    trail = group(root)
  const { hull, wings } = skiff(root)
  const { roost, aura } = bloom(root)
  const fill = new R.Hemisphere(0xffeed9, 0xc0cef5, 1.24)
  root.add(fill)
  const skyline = group(root)
  let chart = 0,
    motes = null
  const hoops = Array.from({ length: 6 }, (_, i) => wreath(root, i === 5))
  const pumps = []
  const camera = view.camera,
    spot = new R.Vec3(),
    target = new R.Vec3()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let fx = 0,
    fz = 0,
    x = 0,
    y = 0,
    z = 0,
    aim = 0,
    index = 0
  for (let n = 0; n < 4; n++) {
    const farmRoot = group(root, a['grove.x'][n] + 0.5, a['grove.y'][n] + 1, a['grove.z'][n] + 0.5)
    farmRoot.rotation.y = Math.atan2(-e.orchardDX(n), -e.orchardDZ(n))
    farm(farmRoot, n)
  }
  const column = i => a['shoot.height'][i]
  const pos = (n, d = 0) => [a['stream.x'][n] - fz * d, a['stream.y'][n], a['stream.z'][n] + fx * d]
  function redraw() {
    dispose(court)
    dispose(trail)
    pumps.length = 0
    index = get('groveId')
    fx = e.orchardDX(index)
    fz = e.orchardDZ(index)
    x = a['grove.x'][index] + 0.5
    y = a['grove.y'][index] + 1
    z = a['grove.z'][index] + 0.5
    aim = Math.atan2(-fx, -fz)
    if (get('atlas') !== chart) {
      chart = get('atlas')
      dispose(skyline)
      skyline.position.set(x, y, z)
      skyline.rotation.y = aim
      motes = panorama(skyline, atlas[chart - 1])
      for (let j = 0; j < 6; j++) {
        const old = hoops[j].groupNode
        dispose(old)
        old.removeFromParent()
        const task = e.chartTask(j === 5 ? e.orchardRare() : j)
        hoops[j] = wreath(root, j === 5, task)
      }
    }
    court.position.set(x, y, z)
    court.rotation.y = aim
    const ground = new Boxes(),
      lit = new Boxes(),
      thread = new Boxes()
    let lastY = e.orchardStart() + 0.25
    for (const side of sides) {
      const h = side < 0 ? e.orchardStart() : e.orchardEnd(),
        x0 = side * 6.05
      ground.add(x0, h * 0.5 - 0.19, 0, 0.24, h + 0.48, 0.24, ink)
      ground.add(x0, 0.22, 0, 0.9, 0.42, 0.76, clay)
      ground.add(x0, 0.43, 0, 0.99, 0.14, 0.95, paper)
      pumps.push(frameGear(court, x0, h + 0.25, side, side < 0 || e.orchardReady() ? water : rose))
    }
    for (let j = 0; j < 5; j++) {
      const h = column(j),
        x0 = 2 * (j - 2),
        active = a['shoot.live'][j]
      const tint = active ? water : '#f0b287'
      ground.add(x0, 0.061, 0, 1.46, 0.118, 1.5, ink)
      if (!h) ground.add(x0, 0.139, 0, 1.2, 0.08, 1.2, clay)
      for (const s of sides) {
        ground.add(x0 + s * 0.625, 0.16, 0, 0.111, 0.24, 1.3, clay)
        ground.add(x0, 0.16, s * 0.625, 1.14, 0.24, 0.11, clay)
        lit.add(x0 + s * 0.616, 0.287, 0.587, 0.153, 0.068, 0.14, tint)
      }
      if (h) {
        for (const s of sides) {
          ground.add(
            x0 + s * 0.251,
            h + 0.231,
            0,
            0.48,
            0.159,
            0.24,
            s > 0 ? '#64b755' : '#96ce62',
            s * 0.58,
          )
        }
        if (j === e.orchardRare() && h === 3) flower(ground, x0, h, 0.14, 0, 0.84)
      }
      const top = h + 0.25
      for (let n = 0; n < 7; n++) {
        const f = (n + 0.5) / 7
        lit.add(
          x0 - 2 + 2 * f,
          lastY + (top - lastY) * f + 0.29 * Math.sin(f * Math.PI),
          -0.32,
          0.168,
          0.13,
          0.125,
          tint,
        )
      }
      lastY = top
    }
    for (let n = 0; n < 7; n++) {
      const f = (n + 0.5) / 7
      lit.add(
        4 + 2 * f,
        lastY + (e.orchardEnd() + 0.25 - lastY) * f + 0.29 * Math.sin(f * Math.PI),
        -0.32,
        0.158,
        0.13,
        0.125,
        e.orchardReady() ? water : paper,
      )
    }
    ground.mesh(court)
    lit.mesh(court, false, false)
    for (let j = 0; j <= 96; j++) {
      const [u, v, w] = pos(j)
      if (j % 2 === 0)
        thread.add(u, v - 0.57, w, 0.138, 0.093, 0.14, e.orchardReady() ? water : paper)
      if (j % 3 === 0)
        for (const side of sides) {
          const [xx, yy, zz] = pos(j, side * a['stream.width'][j])
          thread.add(xx, yy - 0.85, zz, 0.128, 0.21, 0.13, '#fffada')
        }
    }
    thread.mesh(trail, false, false)
    for (let j = 0; j < 6; j++) {
      const k = j === 5 ? e.orchardRare() : j
      const d = j === 5 ? e.rareOffset() : a['blossom.offset'][k]
      const m = hoops[j].groupNode
      m.position.set(...pos(16 * (k + 1), d))
      m.rotation.y = aim
    }
    view.redraw()
  }
  function draw(t, scout = false) {
    const time = reduced ? 0 : t
    const state = get('orchard'),
      building = state === 1
    const q = get('streamProgress')
    const aspect = camera.aspect
    const vertical = aspect < 0.93
    const finale = state === 5 || state === 4
    fill.visible = chart ? e.chartChapter() >= 3 : index === 3
    if (motes) {
      motes.position.set(Math.sin(time * 0.7) * 0.54, Math.cos(time) * 0.78, Math.sin(time) * 0.42)
      skyline.visible = !finale
    }
    roost.visible = finale
    trail.visible = !finale
    court.visible = building && !scout
    for (const [k, v] of pumps.entries())
      v.lock.rotation.z = v.side * time * (k && !e.orchardReady() ? 0.16 : 1.55)
    for (const [i, pair] of hoops.entries()) {
      pair.groupNode.visible =
        !finale &&
        (!chart || i === 5 || e.chartTask(i) !== 4 || !get('rareReady')) &&
        (i !== 5 || !!get('rareReady')) &&
        (building || q < 16 * ((i === 5 ? e.orchardRare() : i) + 1) + 0.46)
      pair.bud.rotation.y = time * 1.8 + i
    }
    if (building && !scout) {
      const distance = vertical ? 18.45 : 12.25
      camera.fov =
        (2 *
          Math.atan((vertical ? 7.34 : Math.max(9.56, aspect * 5.7)) / (distance * aspect)) *
          180) /
        Math.PI
      camera.position.set(x - fx * distance * 0.84, y + distance * 0.59, z - fz * distance * 0.84)
      target.set(x, y + 1.93, z)
    } else if (building) {
      // The forward view keeps both the near launch and the far destination
      // in frame. A side-on view would hide the openings behind their rims.
      const d = vertical ? 3.5 : 16
      camera.position.set(x - fx * 8 + fz * d, y + (vertical ? 27 : 33), z - fz * 8 - fx * d)
      target.set(x + fx * 25, y + 5.25, z + fz * 25)
      camera.fov = vertical ? 61 : 56
    } else if (finale) {
      // Land toward the open apron instead of following the last gate
      // through the trees at the edge of the destination.
      const local = (index + 1) % 4,
        vx = e.orchardDX(local),
        vz = e.orchardDZ(local)
      const cx = a['grove.x'][local] + 0.5,
        cy = a['grove.y'][local] + 1,
        cz = a['grove.z'][local] + 0.5
      const d = vertical ? 16 : 13
      roost.position.set(cx - vz * 1.34, cy, cz + vx * 1.34)
      roost.rotation.y = Math.atan2(-vx, -vz)
      aura.rotation.z = time * 0.38
      const shift = app.py <= 500 && !vertical ? d * aspect * 0.25 : 0
      camera.position.set(cx - vx * d - vz * shift, cy + 7, cz - vz * d + vx * shift)
      target.set(cx - vz * shift, cy + (vertical ? 1.72 : 2.04), cz + vx * shift)
      camera.fov = vertical ? 68 : 58
      hull.position.set(cx + vz * 1.73, cy + 4.19 + Math.sin(time * 2.7) * 0.164, cz - vx * 1.73)
      hull.rotation.set(0.14, roost.rotation.y - 0.74, -0.19, 'YXZ')
    } else {
      const px = get('driftX'),
        py = get('driftY'),
        pz = get('driftZ')
      const at = Math.min(96, Math.floor(q) + 10)
      const d = vertical ? 9.8 : 6.96
      camera.position.set(
        px - fx * d + fz * get('offsetNow') * 0.46,
        py + (vertical ? 3.2 : 2.41),
        pz - fz * d - fx * get('offsetNow') * 0.46,
      )
      target.set(
        a['stream.x'][at] - fz * get('offsetNow') * 0.46,
        py - 0.34,
        a['stream.z'][at] + fx * get('offsetNow') * 0.46,
      )
      camera.fov = vertical ? 74 : 58
    }
    hull.visible = !building
    if (!finale) {
      hull.position.set(get('driftX'), get('driftY'), get('driftZ'))
      hull.rotation.order = 'YXZ'
      hull.rotation.set(
        get('pitchNow') * 0.61,
        aim - (((get('headingNow') + aim + Math.PI * 5) % turn) - Math.PI) * 0.34,
        -get('steerRate') * 0.075,
        'YXZ',
      )
    }
    for (let k = 0; k < 2; k++)
      wings[k].rotation.z = sides[k] * (0.142 + 0.084 * Math.sin(time * 14))
    camera.lookAt(target)
    return { x: target.x, z: target.z }
  }
  function project(i) {
    spot.set(a['shoot.x'][i] + 0.5, a['shoot.y'][i] + 1.0, a['shoot.z'][i] + 0.5)
    spot.project(camera)
    return [(spot.x + 1) * app.px * 0.5, (1 - spot.y) * app.py * 0.5 + Math.min(50, app.py * 0.065)]
  }
  return {
    draw,
    redraw,
    project,
    dispose() {
      dispose(root)
      root.removeFromParent()
    },
  }
}
