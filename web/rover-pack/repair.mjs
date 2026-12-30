// What is broken on a rover, in words for the driver, and what Repair costs.
// The data comes from the area smash: { hits, lost, bent }, see wreck.mjs there.
import { LINES } from './upgrades.mjs'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

// Things every rover can lose: name, what it means for the driver, which side to show.
const LOST = {
  lid: [
    'Lid',
    'Gone. The wind gets in: more drag.',
    { see: -40, far: 2.7, high: 1.25, aim: 0.5 },
    3,
  ],
  pennant: [
    'Pennant',
    'Gone. It does not slow you.',
    { see: -100, far: 2.8, high: 0.8, aim: 0.6 },
    1,
  ],
  lidar: ['Sensor', 'Gone. It does not slow you.', { see: -25, far: 2.4, high: 1, aim: 0.55 }, 2],
  plate: [
    'Number plate',
    'Gone. It does not slow you.',
    { see: 160, far: 2.4, high: 0.6, aim: 0.4 },
    1,
  ],
  bumper: [
    'Bumper',
    'Gone. It does not slow you.',
    { see: -20, far: 2.4, high: 0.45, aim: 0.3 },
    1,
  ],
}
const BENT = [
  ['toe', 'Left wheel', 'Bent. Pulls to the left.', -72],
  ['toe', 'Right wheel', 'Bent. Pulls to the right.', 72],
  ['arm', 'Left suspension', 'Bent. That corner is soft.', -60],
  ['arm', 'Right suspension', 'Bent. That corner is soft.', 60],
]

/**
 * { list: [{ id, name, text, view, slow }], credits }. What slows the rover comes
 * first, what only looks bad last. A repair costs 5 to 20 credits: always less
 * than the last place in a race brings, so nobody is ever stuck.
 */
export function wounds(damage) {
  const list = []
  let harm = 0
  if (!damage || typeof damage !== 'object') return { list, credits: 0 }
  const lost = Array.isArray(damage.lost) ? damage.lost.map(String) : []
  for (const id of lost) {
    const known = LOST[id]
    if (known) {
      const [name, text, view, weight] = known
      list.push({ id, name, text, view, slow: id === 'lid' })
      harm += weight
      continue
    }
    const l = LINES.find(l => id.startsWith(l.id))
    if (!l || list.some(x => x.id === l.id)) continue
    list.push({
      id: l.id,
      name: l.name,
      text: 'A piece is gone. It still works.',
      view: null,
      slow: false,
    })
    harm += 1.5
  }
  const bent = Array.isArray(damage.bent) ? damage.bent : []
  const [left, right] = [0, 1].map(k => Number(bent[k]) || 0)
  BENT.forEach(([kind, name, words, see], k) => {
    const v = Number(bent[k]) || 0
    if (v < 4) return
    // Two wheels bent the same way hold each other: the stronger one pulls.
    const even = kind === 'toe' && Math.abs(left - right) < 10
    const weaker = kind === 'toe' && v < Math.max(left, right)
    const held = even || weaker
    list.push({
      id: kind + k,
      name,
      text: held ? 'Bent. The other side holds against it.' : words,
      view: { see, far: 2.1, high: 0.35, aim: 0.25 },
      slow: !held,
    })
    harm += clamp(v / 100) * 4
  })
  if (Array.isArray(damage.loose) && damage.loose.some(v => v >= 8)) {
    const text = 'Shaken. They fly off sooner.'
    list.push({ id: 'loose', name: 'Loose parts', text, view: null })
    harm += 0.5
  }
  const hits = (Array.isArray(damage.hits) ? damage.hits : []).filter(Array.isArray)
  const nose = hits.filter(h => h[2] < -28 && h[5] !== 1)
  const other = hits.filter(h => !nose.includes(h))
  const force = part => part.reduce((sum, h) => sum + clamp((Number(h[4]) || 0) / 100), 0)
  if (force(nose) > 0.5)
    list.push({
      id: 'nose',
      name: 'Nose',
      text: 'Pushed in. A little less top speed.',
      view: { see: -18, far: 2.3, high: 0.55, aim: 0.38 },
      slow: true,
    })
  else other.push(...nose)
  if (other.length) {
    const worst = other.reduce((a, b) => (b[4] > a[4] ? b : a))
    const see = (Math.atan2(worst[0], -worst[2]) * 180) / Math.PI
    list.push({
      id: 'paint',
      name: other.length > 1 ? 'Dents and scratches' : 'A scratch',
      text: 'Only looks.',
      view: { see: Number.isFinite(see) ? see : -40, far: 2.4, high: 0.6, aim: 0.38 },
      slow: false,
    })
  }
  harm += force(hits)
  if (!list.length) return { list, credits: 0 }
  list.sort((a, b) => b.slow - a.slow)
  return { list, credits: 5 * Math.round(clamp(1 + harm / 3, 1, 4)) }
}

/** Everything back in its place, with the picture of the area smash if it is there. */
export function mend(pack) {
  pack.smash?.repair?.()
}
