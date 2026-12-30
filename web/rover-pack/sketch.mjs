// A small drawing of the rover from above in the race display: what is bent
// turns amber, what is gone stays as a dashed line. A whole rover has none.
import { PIECES } from './wreck.mjs'

// Zones of the hull, clockwise from the nose: [name, path].
const ZONES = [
  ['nose', 'M9 13C9 8 12 6 20 6s11 2 11 7l-3 3H12z'],
  ['left-1', 'M9 13l3 3v14H8V17z'],
  ['left-2', 'M8 30h4v14l-3 4c-1-1-1-3-1-5z'],
  ['right-1', 'M31 13l-3 3v14h4V17z'],
  ['right-2', 'M32 30h-4v14l3 4c1-1 1-3 1-5z'],
  ['tail', 'M12 44h16l3 4c-2 3-6 3-11 3s-9 0-11-3z'],
]
const PARTS = {
  lid: '<rect x="12.6" y="24" width="14.8" height="19.4" rx="2"/>',
  pennant: '<path d="M10.4 25.4L3.6 20.2M3.6 20.2l3.3-.8"/>',
  lidar: '<circle cx="20" cy="19.4" r="3.4"/>',
  plate: '<path d="M17 47.4h6"/>',
  bumper: '<path d="M11 54.2c5 1.4 13 1.4 18 0"/>',
}
const WHEELS = [
  [2.4, 11],
  [2.4, 26],
  [2.4, 41],
  [33.4, 11],
  [33.4, 26],
  [33.4, 41],
]

const zoneOf = (x, y, z) => {
  if (z < -0.27) return 0
  if (z > 0.3) return 5
  return (x < 0 ? 1 : 3) + (z > 0 ? 1 : 0)
}

export function sketch(root) {
  const node = document.createElement('div')
  node.className = 'sketch'
  node.setAttribute('aria-hidden', 'true')
  node.innerHTML = `<svg viewBox="0 0 40 58">${WHEELS.map(
    ([x, y], k) => `<rect data-wheel="${k}" x="${x}" y="${y}" width="4.2" height="9" rx="1.4"/>`,
  ).join(
    '',
  )}${ZONES.map(([name, d]) => `<path data-zone="${name}" d="${d}"/>`).join('')}${PIECES.map(
    name => `<g data-part="${name}">${PARTS[name]}</g>`,
  ).join('')}</svg>`
  root.append(node)
  const zones = [...node.querySelectorAll('[data-zone]')]
  const parts = [...node.querySelectorAll('[data-part]')]
  const wheels = [...node.querySelectorAll('[data-wheel]')]
  const sum = new Float32Array(ZONES.length)
  let seen = -1
  let before = 0
  let beat = false
  return {
    node,
    /** Draws only when something changed. */
    update(harm, me) {
      if (!harm || harm.version === seen) return
      seen = harm.version
      const marks = harm.marks(me)
      sum.fill(0)
      for (let k = 0; k < marks.many; k++) {
        const o = marks.at + k * marks.size
        const s = marks.state
        sum[zoneOf(s[o], s[o + 1], s[o + 2])] += s[o + 6] * (s[o + 7] ? 0.25 : 1)
      }
      let all = 0
      zones.forEach((z, k) => {
        const v = Math.min(3, Math.ceil(sum[k] / 22))
        z.dataset.harm = v
        all += v
      })
      parts.forEach((p, k) => {
        const v = harm.stress(me, k)
        p.dataset.harm = v >= 1 ? 'gone' : v > 0.3 ? 2 : 0
        p.toggleAttribute('hidden', harm.bare(me).includes(PIECES[k]))
        all += v >= 1 ? 4 : v > 0.3 ? 1 : 0
      })
      wheels.forEach((w, k) => {
        const side = k < 3 ? 0 : 1
        const v = k % 3 ? 0 : Math.max(harm.bent(me, side), harm.bent(me, 2 + side))
        w.dataset.harm = Math.min(3, Math.ceil(v * 3 - 0.1))
        all += v > 0.04 ? 1 : 0
        w.style.transform = v > 0.04 ? `rotate(${(side ? 1 : -1) * (4 + v * 14)}deg)` : ''
      })
      node.classList.toggle('on', all > 0)
      if (all > before) {
        // Two names of the same movement: it starts anew without reading the layout.
        beat = !beat
        node.classList.toggle('new', beat)
        node.classList.toggle('new2', !beat)
      }
      before = all
    },
  }
}
