// A route on the user's own island. All operations are local. The result
// passes through the same builder and checks as a hand-edited circuit.
import {
  clamp,
  fromStroke,
  lengthOf,
  trace,
  mod,
  nearest,
  notch,
  pose,
  metresOf,
  tidy,
} from './editor-line.mjs'
import { clean, halfWidth, MOST } from './editor-sketch.mjs'
import * as edit from './editor-edits.mjs'

const gap = (a, b) => Math.hypot(b.x - a.x, b.z - a.z)
const clampLap = m => clamp(Math.round(m), 85, 490)
export function dimensions(points) {
  let minX = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxZ = -Infinity,
    minH = Infinity,
    maxH = -Infinity,
    hasWidth = false
  for (const p of points) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minZ = Math.min(minZ, p.z)
    maxZ = Math.max(maxZ, p.z)
    if (Number.isFinite(p.h)) {
      minH = Math.min(minH, p.h)
      maxH = Math.max(maxH, p.h)
    }
    if (p.width > 0) hasWidth = true
  }
  const join = gap(points.at(-1), points[0])
  const length = lengthOf(points) + join
  if (!(length > 1e-5 && Number.isFinite(length)))
    throw Error('Draw a longer loop with a little room between the sides.')
  const bound = Math.max(maxX - minX, maxZ - minZ)
  if (length > bound * 15 || bound === 0) throw Error('Use a single lap with fewer crossings.')
  return {
    x: (minX + maxX) / 2,
    z: (minZ + maxZ) / 2,
    bound,
    length,
    join,
    minH,
    rise: maxH - minH,
    hasWidth,
  }
}
export function defaults(choice) {
  if (choice.sketch) return {}
  const { length, rise, hasWidth } = dimensions(choice.points)
  return {
    metres: clampLap(choice.format === 'Tiled' || length < 50 ? 235 : length),
    angle: 0,
    reverse: false,
    smooth: 'balanced',
    terrain: rise > 0,
    widths: hasWidth,
  }
}

// Re-sampling by distance keeps turns and straight sections independent of
// pointer sampling frequency or the speed at which a GPS trace was recorded.
function sample(source, count, length) {
  let i = 1,
    from = 0
  let a = source[0],
    b = source[1],
    width = gap(a, b)
  return Array.from({ length: count }, (_, k) => {
    const at = (length * k) / count
    while (i < source.length && at > from + width) {
      from += width
      i++
      a = b
      b = source[i % source.length]
      width = gap(a, b)
    }
    const u = width ? clamp((at - from) / width, 0, 1) : 0
    const mix = key => {
      if (!Number.isFinite(a[key])) return b[key]
      if (!Number.isFinite(b[key])) return a[key]
      return a[key] + u * (b[key] - a[key])
    }
    return { x: mix('x'), z: mix('z'), h: mix('h'), width: mix('width') }
  })
}
function smooth(points, reach) {
  const n = points.length
  if (!reach) return points
  return points.map((point, i) => {
    let x = 0,
      z = 0,
      w = 0
    for (let k = -reach; k <= reach; k++) {
      const f = reach - Math.abs(k) + 1
      const p = points[mod(i + k, n)]
      x += p.x * f
      z += p.z * f
      w += f
    }
    return { ...point, x: x / w, z: z / w }
  })
}
function project(row, q) {
  let best = Infinity,
    closest = 0
  for (let i = 0; i < row.length; i++) {
    const a = row[i]
    const b = row[(i + 1) % row.length]
    const same = ((b.x - a.x) * q.fx + (b.z - a.z) * q.fz) / (gap(a, b) || 1)
    const error = (a.x - q.x) ** 2 + (a.z - q.z) ** 2 + 4 * (1 - same)
    if (error < best) {
      best = error
      closest = i
    }
  }
  return row[closest]
}
const reject = message => {
  throw Error(message)
}
export function confirmRoad(now) {
  if (!now || now.no) reject(edit.WHY[now?.no] ?? 'Try a wider, smoother loop.')
  const proof = edit.prove(now)
  if (proof.stop) reject(proof.stop.text)
  return { ...now, proof }
}
export function buildRoute(choice, options = defaults(choice)) {
  if (choice.sketch) return confirmRoad(edit.open(choice.sketch))
  const { smooth: style, reverse, terrain, widths } = options
  const angle = (options.angle * Math.PI) / 180
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const source = choice.points
  const info = dimensions(source)
  const metres = clampLap(options.metres)
  const count = Math.max(128, Math.round(metres * 1.4))
  const samples = sample(source, count, info.length)
  const row = samples.map(p => {
    const dx = p.x - info.x,
      dz = p.z - info.z
    return { ...p, x: dx * c - dz * s, z: dx * s + dz * c }
  })
  if (reverse) row.reverse()
  const soft = smooth(row, { precise: 0, balanced: 4, flow: 10 }[style] ?? 4)
  const after = dimensions(soft)
  const factor = Math.min(metres / after.length, 150 / after.bound)
  const fit = soft.map(p => ({ ...p, x: (p.x - after.x) * factor, z: (p.z - after.z) * factor }))
  if (Math.min(...fit.map(p => p.x)) > -2 || Math.min(...fit.map(p => p.z)) > -2)
    reject('Give the two sides of the route more room.')
  const made = trace(fit, 2) ?? fromStroke(fit, { wide: 2 })
  if (!made) reject('Try a larger lap or more smoothing. Leave room between both sides.')
  const rise = info.rise > 0 ? Math.min(factor, 6 / info.rise) : 0
  const points = made.points.map((p, i) => {
    if (!rise || !terrain) return p
    const origin = project(fit, pose(made.road, metresOf(made.road, i)))
    return tidy({ ...p, h: ((origin.h ?? info.minH) - info.minH) * rise })
  })
  const width = []
  if (widths && info.hasWidth) {
    const fields = Math.min(MOST.knots, Math.max(12, Math.ceil(made.road.length / 7)))
    for (let k = 0; k < fields; k++) {
      const pos = pose(made.road, (k * made.road.length) / fields)
      const value = project(fit, pos).width
      width.push([
        notch(nearest(made.road, pos.x, pos.z, pos).u, points.length),
        halfWidth(value > 0 ? value / 2 : 3),
      ])
    }
  }
  const shape = clean({ points, start: made.start, name: choice.name, width })
  const result = confirmRoad(edit.open(shape))
  return {
    ...result,
    bounded: factor < metres / after.length - 0.0001,
    joined: info.join / info.length > 0.045,
    outline: fit,
    height: rise > 0 && !!terrain,
    metres: result.line.length,
  }
}

// Route coordinates only. No phone position, profile, time or personal data.
export function csvOf(track) {
  const short = n => Number(n.toFixed(3))
  const count = Math.ceil(track.length)
  const rows = ['x,z,height,width']
  for (let i = 0; i <= count; i++) {
    const p = track.nodes[Math.round((i * track.nodes.length) / count) % track.nodes.length]
    rows.push([p.x, p.z, p.floor, 2 * p.width].map(short).join(','))
  }
  return rows.join('\n') + '\n'
}
