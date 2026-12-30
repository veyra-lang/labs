// What things sound like when they are hit: wood, plastic, metal, card, ice…
//
// Every sound is worked out once from the way such a thing rings (a few modes
// that die away, a burst of noise, cracks) into short buffers. A hit then only
// plays a buffer: louder and brighter when harder, deeper when bigger.

// base: lowest tone in Hz. modes: the other tones over it. ring: seconds until
// the lowest is gone. dull: how much faster high tones die. air: noise [level,
// Hz, seconds]. thump: [level, Hz, seconds]. cracks: [how many, over seconds].
const WAYS = {
  wood: {
    base: 330,
    modes: [1, 2.1, 2.76, 4.2, 5.4, 7.3],
    ring: 0.07,
    dull: 0.8,
    air: [0.5, 2600, 0.03],
    thump: [0.7, 118, 0.07],
  },
  snap: {
    base: 520,
    modes: [1, 1.9, 2.76, 4.6, 6.2, 8.8],
    ring: 0.05,
    dull: 0.5,
    air: [0.9, 4200, 0.05],
    thump: [0.8, 105, 0.09],
    cracks: [11, 0.16],
  },
  plastic: {
    base: 172,
    modes: [1, 1.62, 2.31, 3.4, 4.9],
    ring: 0.085,
    dull: 1.2,
    air: [0.45, 1800, 0.025],
    thump: [0.6, 92, 0.08],
  },
  metal: {
    base: 410,
    modes: [1, 1.51, 2.02, 2.67, 3.41, 4.33, 5.62, 7.1],
    ring: 0.42,
    dull: 0.55,
    air: [0.55, 5200, 0.02],
    thump: [0.4, 130, 0.05],
  },
  card: {
    base: 140,
    modes: [1, 1.7, 2.6],
    ring: 0.045,
    dull: 1.6,
    air: [0.9, 900, 0.07],
    thump: [0.9, 84, 0.08],
  },
  ice: {
    base: 2350,
    modes: [1, 1.34, 1.83, 2.4, 2.95],
    ring: 0.13,
    dull: 0.3,
    air: [0.5, 7000, 0.05],
    cracks: [22, 0.3],
  },
  soft: { base: 90, modes: [1], ring: 0.03, dull: 1, air: [1, 620, 0.19], thump: [0.6, 72, 0.09] },
  leaf: { base: 200, modes: [1], ring: 0.01, dull: 1, air: [0.9, 4600, 0.26], cracks: [40, 0.26] },
  // The hull of a rover: a big sheet, stiffened, with a heavy frame behind.
  hull: {
    base: 146,
    modes: [1, 1.42, 1.93, 2.74, 3.6, 5.1, 7.4],
    ring: 0.17,
    dull: 0.9,
    air: [0.8, 3000, 0.045],
    thump: [1.3, 62, 0.13],
    cracks: [6, 0.07],
  },
}
const SOUNDS_LIKE = {
  paper: 'card',
  straw: 'leaf',
  snow: 'soft',
  sand: 'soft',
  soil: 'soft',
  fruit: 'card',
  glass: 'ice',
  cloth: 'leaf',
  stone: 'wood',
}
const TAKES = 3

function dice(seed) {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One sound as samples, -1..1. */
export function strike(name, take = 0, rate = 32000) {
  const way = WAYS[name]
  const roll = dice(take * 7919 + name.length * 131 + name.charCodeAt(0))
  const long = Math.max(way.ring * 3.4, way.air[2] * 4, (way.cracks?.[1] ?? 0) + 0.1, 0.12)
  const out = new Float32Array(Math.ceil(long * rate))
  const ring = (at, base, level, decay) => {
    for (const m of way.modes) {
      const f = base * m * (0.985 + roll() * 0.03)
      if (f > rate * 0.42) continue
      const w = (2 * Math.PI * f) / rate
      const k = Math.exp(-1 / (rate * (decay / m ** way.dull)))
      const phase = roll() * 0.6
      const a = (level * (0.55 + roll() * 0.45)) / m ** 0.55
      const end = Math.min(out.length, at + Math.ceil((decay / m ** way.dull) * 7 * rate))
      // A tone that dies away, from its last two samples.
      const c = 2 * Math.cos(w) * k
      let y2 = Math.sin(phase - w) * a
      let y1 = Math.sin(phase) * a
      for (let i = at; i < end; i++) {
        out[i] += y1
        const y = c * y1 - k * k * y2
        y2 = y1
        y1 = y
      }
    }
  }
  ring(0, way.base, 0.32, way.ring)
  if (way.thump) {
    const [level, hz, decay] = way.thump
    let phase = 0
    for (let i = 0; i < out.length; i++) {
      const t = i / rate
      phase += (2 * Math.PI * hz * (1 + 1.4 * Math.exp(-t / 0.012))) / rate
      out[i] += Math.sin(phase) * level * Math.exp(-t / decay)
    }
  }
  {
    const [level, hz, decay] = way.air
    const c = 1 - Math.exp((-2 * Math.PI * hz) / rate)
    let low = 0
    let high = 0
    for (let i = 0; i < out.length; i++) {
      low += (roll() * 2 - 1 - low) * c
      high += (low - high) * 0.02
      out[i] += (low - high) * level * Math.exp(-i / rate / decay) * 1.6
    }
  }
  if (way.cracks) {
    const [many, over] = way.cracks
    for (let n = 0; n < many; n++) {
      const t = roll() ** 1.6 * over
      const at = Math.floor(t * rate)
      const level = (0.18 + roll() * 0.3) * (1 - (t / over) * 0.7)
      if (name !== 'leaf') ring(at, way.base * (1.2 + roll() * 1.6), level * 0.5, way.ring * 0.35)
      // A crack is a very short burst.
      let a = level
      for (let i = at; i < Math.min(out.length, at + rate * 0.006); i++) {
        out[i] += (roll() * 2 - 1) * a
        a *= 0.985
      }
    }
  }
  let top = 0
  for (const v of out) top = Math.max(top, Math.abs(v))
  // No click at the end.
  const fade = Math.min(out.length, rate * 0.02)
  for (let i = 0; i < out.length; i++)
    out[i] *= (0.9 / (top || 1)) * Math.min(1, (out.length - i) / fade)
  return out
}

/** A player of hits. `volume()` is 0..1 from the settings. */
export function bangs(context, to, volume) {
  const names = Object.keys(WAYS)
  const takes = new Map()
  let next = 0
  let busy = 0
  let turn = 0
  // One sound at a time, long before anything is hit.
  const timer = setInterval(() => {
    const name = names[Math.floor(next / TAKES)]
    if (!name) return clearInterval(timer)
    const data = strike(name, next % TAKES)
    const buffer = context.createBuffer(1, data.length, 32000)
    buffer.copyToChannel(data, 0)
    if (next % TAKES === 0) takes.set(name, [])
    takes.get(name).push(buffer)
    next++
  }, 90)
  return {
    /**
     * what: a material. speed: m/s of the hit. mass: kg, bigger is deeper.
     * far: metres to the ear. side: -1 left to 1 right.
     */
    play(what, speed, { mass = 1, far = 0, side = 0, late = 0 } = {}) {
      const list = takes.get(WAYS[what] ? what : SOUNDS_LIKE[what])
      const v = volume()
      if (!list?.length || !v || context.state !== 'running' || busy > 13) return
      const hard = Math.min(1, speed / 9)
      const loud = v * 0.62 * Math.min(1, 0.05 + hard ** 1.15) * Math.min(1, 0.55 + mass * 0.12)
      const gain = loud / (1 + (far / 6) ** 2 * 0.8)
      if (gain < 0.004) return
      const t = context.currentTime + late
      const source = context.createBufferSource()
      turn = (turn * 5 + 3) % 97
      source.buffer = list[turn % list.length]
      source.playbackRate.value = (1.22 / Math.max(0.4, mass) ** 0.16) * (0.93 + (turn / 97) * 0.14)
      const cut = context.createBiquadFilter()
      cut.type = 'lowpass'
      cut.frequency.value = (900 + 15000 * hard ** 0.8) / (1 + far / 30)
      const level = context.createGain()
      level.gain.value = gain
      const pan = context.createStereoPanner()
      pan.pan.value = Math.max(-0.85, Math.min(0.85, side))
      source.connect(cut).connect(level).connect(pan).connect(to)
      busy++
      source.onended = () => {
        busy--
        pan.disconnect()
      }
      source.start(t)
    },
    stop: () => clearInterval(timer),
  }
}
