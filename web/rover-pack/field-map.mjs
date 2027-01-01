import { HZ } from './race.mjs'

export const dense = race => race.mode === 'bots' && race.players.length > 10

const coord = (x, y) => x.toFixed(2) + ' ' + y.toFixed(2)
const set = (node, key, value) => {
  if (node.getAttribute(key) !== value) node.setAttribute(key, value)
}

// Sample the track once, then accumulate traffic by distance around the loop.
// Two nearby bends should never fuse just because they project to the same cell.
function traffic(track, point, scale) {
  const n = Math.max(64, Math.min(384, Math.ceil((track.length * scale) / 4)))
  const step = n / track.length
  const raw = new Float32Array(n)
  const density = new Float32Array(n)
  const route = Array.from({ length: n }, (_, i) => point(track.sample(i / step)))
  const vertex = route.map(([x, y]) => 'L' + coord(x, y))
  // Clip each stroke to *fractional* threshold crossings. This is what lets a
  // moving pack slide around corners instead of popping ahead a bin at a time.
  function stroke(limit) {
    let start = 0
    while (start < n && density[start] >= limit) start++
    if (start === n) return 'M' + vertex[0].slice(1) + vertex.slice(1).join('') + 'Z'
    let path = ''
    let j = start
    do {
      const i = j
      j = j + 1 === n ? 0 : j + 1
      const a = density[i],
        b = density[j]
      if (a < limit !== b < limit) {
        const t = (limit - a) / (b - a)
        const p = route[i],
          q = route[j]
        path += (b > a ? 'M' : 'L') + coord(p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]))
      }
      if (b >= limit) path += vertex[j]
    } while (j !== start)
    return path
  }
  return {
    clear() {
      raw.fill(0)
    },
    add(s) {
      const k = s * step
      const pos = k - Math.floor(k / n) * n
      const base = Math.floor(pos)
      const i = base === n ? 0 : base
      const t = pos - base
      raw[i] += 1 - t
      raw[i + 1 === n ? 0 : i + 1] += t
    },
    draw(dt, occupied, group) {
      // A short, frame-rate independent decay absorbs lane changes and contacts.
      // Seeking, switching driver or a suspension of the tab must clear it.
      // Avoid a long-lived tail after a large pile-up breaks apart.
      for (let i = 0; i < n; i++) if (raw[i] > 2) raw[i] = 2 + 0.45 * Math.log1p(raw[i] - 2)
      const weight = dt > 0 && dt < HZ / 4 ? -Math.expm1(-dt / (HZ * 0.085)) : 1
      for (let i = 0; i < n; i++) {
        const sample =
          raw[i] +
          0.69 * (raw[i ? i - 1 : n - 1] + raw[(i + 1) % n]) +
          0.21 * (raw[i < 2 ? i + n - 2 : i - 2] + raw[(i + 2) % n])
        density[i] += (sample - density[i]) * weight
      }
      set(occupied, 'd', stroke(0.64))
      set(group, 'd', stroke(2.15))
    },
  }
}

/** Constant SVG node count. The arrow, leader and nearest places follow the
 * simulation on every rendered frame, including back-to-back replay seeks. */
export function fieldMap(host, svg, race) {
  if (!dense(race)) return null
  const point = host.spot(race.track)
  const [ox, oy] = point({ x: 0, z: 0 })
  const scale = point({ x: 1, z: 1 })[0] - ox
  const bands = race.players.length > 32 ? traffic(race.track, point, scale) : null
  svg.insertAdjacentHTML(
    'beforeend',
    '<g class="field-dots" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
      '<path stroke="#102333" stroke-opacity=".86" stroke-width="11"/><path stroke="#7ee5ff" stroke-width="6.6"/>' +
      '<path stroke="#0a0e13" stroke-width="11"/><path stroke="#fffdf2" stroke-width="6.5"/></g>' +
      '<circle class="field-first" r="7" fill="#ffac3a" stroke="#14161b" stroke-width="3"/>' +
      '<path class="field-me" d="M0 -23 14 13 0 8 -14 13Z" fill="#ebff00" stroke="#0a0e12" stroke-width="4" stroke-linejoin="round"/>',
  )
  const [occupied, group, edge, dots] = svg.querySelector('.field-dots').children
  const arrow = svg.querySelector('.field-me'),
    front = svg.querySelector('.field-first')
  let last = -Infinity,
    focus = -1
  return ({ cars, tick }, me) => {
    if (tick === last && focus === me) return
    const elapsed = focus === me ? tick - last : 0
    last = tick
    focus = me
    const car = cars[me]
    const px = ox + car.x * scale,
      py = oy + car.z * scale
    set(arrow, 'transform', `translate(${coord(px, py)}) rotate(${(car.yaw * 57.2958).toFixed(1)})`)
    let path = '',
      leader = ''
    bands?.clear()
    for (let i = 0; i < cars.length; i++) {
      if (i === me) continue
      const c = cars[i]
      if (c.out || (c.finished && tick / HZ - c.finished > 4)) continue
      if (bands && c.place !== 1) {
        bands.add(c.s)
        if (Math.abs(c.place - car.place) > 2) continue
      }
      const x = ox + c.x * scale,
        y = oy + c.z * scale
      if (x < 0 || y < 0 || x >= 256 || y >= 256 || (x - px) ** 2 + (y - py) ** 2 < 180) continue
      if (c.place === 1) leader = 'translate(' + coord(x, y) + ')'
      else path += 'M' + coord(x, y) + 'h.01'
    }
    bands?.draw(elapsed, occupied, group)
    set(edge, 'd', path)
    set(dots, 'd', path)
    set(front, 'visibility', leader ? 'visible' : 'hidden')
    if (leader) set(front, 'transform', leader)
  }
}
