// Every instrument of the songs, computed: strings as delay loops, bars and cymbals as sums of
// their modes, drum skins with a falling pitch, organs from one period of their wave.
// The page runs this in a worker, so `studio` must not use anything from outside itself.
export function studio(rate) {
  const TAU = Math.PI * 2
  const hz = m => 440 * 2 ** ((m - 69) / 12)
  const amp = db => 10 ** (db / 20)
  let state = 1
  const rnd = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const white = () => rnd() * 2 - 1
  const seed = text => {
    state = 2166136261
    for (const c of text) state = Math.imul(state ^ c.charCodeAt(0), 16777619)
  }
  const blank = seconds => new Float32Array(Math.max(64, Math.ceil(seconds * rate)))

  // ---- tools ----
  /** A second-order filter over the whole sound, in place. */
  function eq(x, type, f, q = 0.7, db = 0) {
    const w = (TAU * Math.min(f, rate * 0.46)) / rate
    const c = Math.cos(w)
    const al = Math.sin(w) / (2 * q)
    const A = 10 ** (db / 40)
    let b0, b1, b2, a0, a1, a2
    if (type === 'low')
      [b0, b1, b2, a0, a1, a2] = [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al]
    else if (type === 'high')
      [b0, b1, b2, a0, a1, a2] = [(1 + c) / 2, -1 - c, (1 + c) / 2, 1 + al, -2 * c, 1 - al]
    else if (type === 'band') [b0, b1, b2, a0, a1, a2] = [al, 0, -al, 1 + al, -2 * c, 1 - al]
    else if (type === 'peak')
      [b0, b1, b2, a0, a1, a2] = [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A]
    else {
      const s = 2 * Math.sqrt(A) * al
      const k = type === 'shelf' ? 1 : -1 // shelf: above f, floor: below f
      b0 = A * (A + 1 + k * (A - 1) * c + s)
      b1 = -2 * k * A * (A - 1 + k * (A + 1) * c)
      b2 = A * (A + 1 + k * (A - 1) * c - s)
      a0 = A + 1 - k * (A - 1) * c + s
      a1 = 2 * k * (A - 1 - k * (A + 1) * c)
      a2 = A + 1 - k * (A - 1) * c - s
    }
    b0 /= a0
    b1 /= a0
    b2 /= a0
    a1 /= a0
    a2 /= a0
    let x1 = 0
    let x2 = 0
    let y1 = 0
    let y2 = 0
    for (let i = 0; i < x.length; i++) {
      const v = x[i]
      const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
      x2 = x1
      x1 = v
      y2 = y1
      y1 = y
      x[i] = y
    }
    return x
  }
  const mix = (to, from, gain = 1, late = 0) => {
    const k = Math.round(late * rate)
    for (let i = 0; i < from.length && i + k < to.length; i++) to[i + k] += from[i] * gain
    return to
  }
  /** White noise under a curve that rises in `up` seconds and falls 60 dB in `down`. */
  function puff(seconds, up, down) {
    const out = blank(seconds)
    const k = Math.log(1000) / down
    for (let i = 0; i < out.length; i++) {
      const t = i / rate
      out[i] = white() * (t < up ? t / up : Math.exp(-(t - up) * k))
    }
    return out
  }
  // Four times the sample rate around a bent curve, so that a loud string does not fold back.
  const TAPS = 48
  const sinc = Float64Array.from({ length: TAPS * 2 + 1 }, (_, i) => {
    const n = i - TAPS
    const w = 0.5 + 0.5 * Math.cos((Math.PI * n) / (TAPS + 1))
    return n ? (Math.sin((Math.PI * n * 0.9) / 4) / (Math.PI * n)) * w : 0.9 / 4
  })
  function bend(x, curve) {
    const up = new Float32Array(x.length * 4)
    for (let i = 0; i < x.length; i++) {
      const v = x[i] * 4
      if (Math.abs(v) < 1e-7) continue
      for (let k = Math.max(0, TAPS - i * 4); k < sinc.length; k++) {
        const j = i * 4 + k - TAPS
        if (j >= up.length) break
        up[j] += v * sinc[k]
      }
    }
    for (let i = 0; i < up.length; i++) up[i] = curve(up[i])
    for (let i = 0; i < x.length; i++) {
      let v = 0
      for (let k = Math.max(0, TAPS - i * 4); k < sinc.length; k++) {
        const j = i * 4 + k - TAPS
        if (j >= up.length) break
        v += up[j] * sinc[k]
      }
      x[i] = v
    }
    return x
  }
  const soft = (x, drive) => {
    for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * drive) / drive
    return x
  }
  const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9)
  const scale = (x, g) => {
    for (let i = 0; i < x.length; i++) x[i] *= g
    return x
  }
  /** Loudness of the strongest 50 ms, roughly as the ear weighs it. */
  function loud(x) {
    const y = eq(eq(x.slice(0, Math.ceil(rate * 0.6)), 'high', 45, 0.5), 'shelf', 1700, 0.7, 4)
    const step = Math.ceil(rate * 0.025)
    let best = 1e-12
    for (let i = 0; i + step < y.length; i += step) {
      let sum = 0
      for (let j = i; j < Math.min(y.length, i + 2 * step); j++) sum += y[j] * y[j]
      best = Math.max(best, sum / (2 * step))
    }
    return Math.sqrt(best)
  }
  const finish = (x, fade = 0.02) => {
    scale(x, 0.1 / loud(x))
    // What nobody hears is not kept.
    let end = x.length
    while (end > 1000 && Math.abs(x[end - 1]) < 0.00012) end--
    x = x.slice(0, end)
    const n = Math.min(x.length, Math.ceil(fade * rate))
    for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n
    return x
  }

  // ---- strings ----
  /**
   * One string: a loop of one period that loses a little on every round.
   * ring: seconds to -60 dB at the pitch, ringHigh: the same at `high` Hz, at: where it is
   * plucked (0..0.5 of its length), ear: where the pickup sits (0: at the bridge), soft: the
   * corner of the pluck in Hz, scrape: noise of the pick, stiff: how much the overtones stretch.
   */
  function string(o) {
    const f = o.f
    const out = blank(o.seconds)
    const w0 = (TAU * f) / rate
    const wh = (TAU * Math.max(o.high ?? 4000, f * 2.5)) / rate
    const R = 10 ** ((-3 / f) * (1 / o.ringHigh - 1 / o.ring))
    const A = 1 - R * R
    const B = Math.cos(w0) - R * R * Math.cos(Math.min(wh, 3))
    const a = A < 1e-9 ? 0 : Math.max(0, (B - Math.sqrt(Math.max(0, B * B - A * A))) / A)
    const g = 10 ** (-3 / (f * o.ring)) * Math.sqrt(1 - 2 * a * Math.cos(w0) + a * a)
    const stiff = o.stiff ?? 0
    const cells = stiff ? 4 : 0
    let delay = rate / f - Math.atan2(a * Math.sin(w0), 1 - a * Math.cos(w0)) / w0
    if (cells) {
      // Phase delay of (c + z^-1) / (1 + c z^-1) with c = -stiff.
      const c = -stiff
      const top = Math.atan2(-Math.sin(w0), c + Math.cos(w0))
      const low = Math.atan2(-c * Math.sin(w0), 1 + c * Math.cos(w0))
      delay -= (cells * -(top - low)) / w0
    }
    let whole = Math.floor(delay - 0.35)
    if (whole < 2) whole = 2
    const part = delay - whole
    const c = Math.sin(((1 - part) * w0) / 2) / Math.sin(((1 + part) * w0) / 2)
    // The pluck: a short pulse, softened, minus the same pulse from the other side.
    const period = rate / f
    const size = Math.ceil(period * 2 + rate * 0.012)
    const pluck = new Float32Array(size)
    const width = Math.max(2, (o.width ?? 0.00035) * rate)
    for (let i = 0; i < width; i++) pluck[i] = 0.5 - 0.5 * Math.cos((TAU * (i + 0.5)) / width)
    const scrape = o.scrape ?? 0.05
    for (let i = 0; i < rate * 0.006; i++)
      pluck[i] += (white() * scrape * width * 0.25 * (1 - i / (rate * 0.006))) / 2
    const comb = (x, at) => {
      if (!at) return x
      const k = Math.max(1, Math.round(at * period))
      const y = x.slice()
      for (let i = k; i < x.length; i++) y[i] -= x[i - k]
      return y
    }
    let e = comb(pluck, o.at ?? 0.13)
    e = comb(e, o.ear ?? 0)
    if (o.soft) {
      const k = 1 - Math.exp((-TAU * o.soft) / rate)
      let v = 0
      for (let i = 0; i < e.length; i++) e[i] = v += k * (e[i] - v)
    }
    const line = new Float64Array(whole)
    const ax = new Float64Array(4)
    const ay = new Float64Array(4)
    let at = 0
    let lp = 0
    let x1 = 0
    let y1 = 0
    for (let i = 0; i < out.length; i++) {
      let v = line[at]
      lp = v * g + a * lp
      v = lp
      for (let k = 0; k < cells; k++) {
        const y = -stiff * v + ax[k] + stiff * ay[k]
        ax[k] = v
        ay[k] = y
        v = y
      }
      const y = c * v + x1 - c * y1
      x1 = v
      y1 = y
      const now = y + (i < size ? e[i] : 0)
      line[at] = now
      if (++at === whole) at = 0
      out[i] = now
    }
    return out
  }
  /** Several strings of one course, each a little off, with two planes of motion. */
  function course(o, cents = [0]) {
    const out = blank(o.seconds)
    cents.forEach((k, i) => {
      const off = k + white() * 0.6
      mix(out, string({ ...o, f: o.f * 2 ** (off / 1200) }), 0.72, i * (o.gap ?? 0))
      mix(
        out,
        string({ ...o, f: o.f * 2 ** ((off + 0.9) / 1200), ring: o.ring * 0.45, scrape: 0 }),
        0.28,
        i * (o.gap ?? 0),
      )
    })
    return out
  }
  /** The wooden box behind a string: a few low resonances by hand, many small ones by chance. */
  function box(x, low, { from = 900, to = 4500, count = 14, high = 0.16, dry = 0.55, id = 'box' }) {
    const out = scale(x.slice(), dry)
    for (const [f, q, g] of low) mix(out, eq(x.slice(), 'band', f, q), g)
    seed(id)
    for (let i = 0; i < count; i++) {
      const f = from * (to / from) ** ((i + rnd()) / count)
      mix(out, eq(x.slice(), 'band', f, 9 + rnd() * 14), (rnd() < 0.5 ? -1 : 1) * high)
    }
    return out
  }
  const open = [40, 45, 50, 55, 59, 64] // a guitar
  const fret = (m, strings = open) => 2 ** ((m - (strings.findLast(s => s <= m + 0.01) ?? m)) / 12)

  // ---- bars, bells, plates ----
  /** Resonators struck by `hit`: [frequency, level, seconds to -60 dB]. */
  function modes(list, seconds, hit) {
    const out = blank(seconds)
    for (const [f, a, t60] of list) {
      if (f > rate * 0.45) continue
      const r = 10 ** (-3 / (t60 * rate))
      const w = (TAU * f) / rate
      const c1 = 2 * r * Math.cos(w)
      const c2 = r * r
      const k = a * Math.sin(w)
      let y1 = 0
      let y2 = 0
      const end = Math.min(out.length, Math.ceil(t60 * rate * 1.3) + hit.length)
      for (let i = 0; i < end; i++) {
        const y = c1 * y1 - c2 * y2 + (i < hit.length ? k * hit[i] : 0)
        y2 = y1
        y1 = y
        out[i] += y
      }
    }
    return out
  }
  /** The touch of a mallet: a smooth pulse. A hard one is short and wakes the high modes. */
  const touch = (ms, grit = 0) => {
    const n = Math.max(2, Math.round((ms / 1000) * rate))
    return Float32Array.from(
      { length: n },
      (_, i) => ((0.5 - 0.5 * Math.cos((TAU * (i + 0.5)) / n)) * 2 + white() * grit) / n,
    )
  }
  /** A thin plate: hundreds of modes, the high ones start later and die sooner. */
  function plate(o) {
    const list = []
    for (let i = 0; i < o.count; i++) {
      const f = o.from * (o.to / o.from) ** ((i + rnd() * 0.95) / o.count)
      const tilt = Math.exp(-((Math.log2(f / o.centre) / o.spread) ** 2))
      list.push([f, tilt * (0.35 + rnd()), o.ring * (f / 1000) ** -o.fall * (0.7 + rnd() * 0.6)])
    }
    const hit = puff(o.rise * 4, o.rise * 0.3, o.rise * 4)
    for (let i = 0; i < Math.min(hit.length, rate * 0.0006); i++) hit[i] += o.stick ?? 0
    return modes(list, o.seconds, scale(hit, 0.02))
  }

  // ---- skins ----
  /** A drum head: its pitch falls as the stroke dies. */
  function skin({ f, drop = 0.6, fall = 0.02, ring, tones, seconds }) {
    const out = blank(seconds)
    for (const [ratio, a, life] of tones) {
      let phase = 0
      const k = Math.log(1000) / (ring * life)
      for (let i = 0; i < out.length; i++) {
        const t = i / rate
        phase += (TAU * f * ratio * (1 + drop * Math.exp(-t / fall))) / rate
        out[i] += Math.sin(phase) * a * Math.exp(-t * k) * Math.min(1, t * 1500)
      }
    }
    return out
  }

  // ---- waves that last ----
  /** One period from the levels of its overtones, read at a pitch that may sway. */
  function wave(levels, o) {
    const size = 4096
    const table = new Float32Array(size + 1)
    levels.forEach((a, k) => {
      if (!a || o.f * (k + 1) > rate * 0.42) return
      const p = rnd() * TAU
      for (let i = 0; i <= size; i++) table[i] += a * Math.sin((TAU * (k + 1) * i) / size + p)
    })
    const out = blank(o.seconds)
    let phase = rnd()
    for (let i = 0; i < out.length; i++) {
      const t = i / rate
      const sway = (o.sway ?? 0) * Math.min(1, t / (o.after ?? 0.01))
      phase += (o.f * 2 ** ((sway * Math.sin(TAU * (o.speed ?? 6) * t)) / 1200)) / rate
      phase -= Math.floor(phase)
      const x = phase * size
      const k = Math.floor(x)
      out[i] = table[k] + (table[k + 1] - table[k]) * (x - k)
    }
    return out
  }
  const swell = (x, up, down) => {
    for (let i = 0; i < x.length; i++) {
      const t = i / rate
      x[i] *= Math.min(1, t / up) * Math.min(1, (x.length / rate - t) / down)
    }
    return x
  }

  // ---- the instruments ----
  // o: m the note, v how hard 0..1, seconds, take a number for the chance in it.
  const voices = {
    // Electric guitar, picked near the bridge, through a small valve amplifier.
    twang(o) {
      const f = hz(o.m)
      const bend1 = fret(o.m)
      const x = course(
        {
          f,
          seconds: o.seconds,
          ring: 7 * (110 / f) ** 0.4,
          ringHigh: 1.1,
          high: 3500,
          at: Math.min(0.4, 0.125 * bend1),
          ear: Math.min(0.45, 0.13 * bend1),
          soft: 2200 + 5200 * o.v,
          width: 0.00025,
          scrape: 0.25,
          stiff: 0.06,
        },
        [0],
      )
      scale(x, (0.5 + 0.9 * o.v) / peak(x))
      eq(x, 'high', 95, 0.7)
      eq(x, 'peak', 480, 0.9, -2)
      bend(x, v => Math.tanh(1.5 * v + 0.12) - 0.1194)
      eq(x, 'floor', 420, 0.7, 3)
      eq(x, 'peak', 2700, 0.8, 4)
      eq(x, 'low', 5600, 0.8)
      return eq(x, 'low', 6800, 0.6)
    },
    // The same guitar with the heel of the hand on the bridge.
    mute(o) {
      const f = hz(o.m)
      const x = course({
        f,
        seconds: o.seconds,
        ring: 0.3,
        ringHigh: 0.05,
        high: 3000,
        at: 0.12,
        ear: 0.09 * fret(o.m),
        soft: 1500 + 3000 * o.v,
        width: 0.0004,
        scrape: 0.5,
      })
      scale(x, 0.9 / peak(x))
      soft(eq(x, 'high', 100, 0.7), 1.4)
      eq(x, 'peak', 1900, 1, 4)
      return eq(x, 'low', 4600, 0.7)
    },
    // Upstroke chops of a hollow guitar. The left hand lets go at once.
    chop(o) {
      const f = hz(o.m)
      const x = course(
        {
          f,
          seconds: o.seconds,
          ring: 0.55,
          ringHigh: 0.14,
          high: 3500,
          at: 0.17,
          ear: 0.12,
          soft: 2400 + 3800 * o.v,
          width: 0.0003,
          scrape: 0.35,
        },
        [0],
      )
      eq(x, 'high', 210, 0.7)
      eq(x, 'peak', 1100, 0.8, 3)
      eq(x, 'peak', 3400, 0.8, 5)
      return eq(x, 'low', 7400, 0.7)
    },
    // Double bass, two fingers. Gut-like strings, a big box.
    upright(o) {
      const f = hz(o.m)
      const x = course(
        {
          f,
          seconds: o.seconds,
          ring: 2.4 * (55 / f) ** 0.3,
          ringHigh: 0.12,
          high: 1500,
          at: 0.22,
          soft: 260 + 620 * o.v,
          width: 0.0018,
          scrape: 0.02,
          stiff: 0.1,
        },
        [0, 3],
      )
      const out = box(
        x,
        [
          [62, 5, 0.55],
          [102, 7, 0.7],
          [165, 8, 0.45],
          [220, 9, 0.4],
          [410, 7, 0.3],
          [640, 8, 0.22],
        ],
        { from: 700, to: 2200, count: 8, high: 0.12, dry: 0.7, id: 'upright' },
      )
      // The finger leaves the string, the string meets the wood.
      const knock = eq(eq(puff(0.05, 0.002, 0.03), 'band', 780, 1.2), 'low', 2200)
      mix(out, knock, (0.05 + 0.1 * o.v) * peak(out) * 2)
      return eq(eq(out, 'high', 34, 0.7), 'low', 3400, 0.6)
    },
    // Electric bass with a pick, flat strings and felt at the bridge.
    pick(o) {
      const f = hz(o.m)
      const x = course({
        f,
        seconds: o.seconds,
        ring: 2.2,
        ringHigh: 0.16,
        high: 1800,
        at: 0.12,
        ear: 0.16,
        soft: 700 + 1500 * o.v,
        width: 0.0006,
        scrape: 0.2,
        stiff: 0.12,
      })
      scale(x, 0.9 / peak(x))
      soft(x, 1.6)
      eq(x, 'peak', 90, 0.9, 3)
      eq(x, 'peak', 850, 1.1, 3)
      return eq(eq(x, 'high', 38, 0.7), 'low', 3200, 0.7)
    },
    // The organ: nine drawbars, the click of the keys, the slow side of a turning speaker.
    organ(o) {
      const bars = o.bars ?? [7, 3, 8, 6, 0, 0, 0, 0, 2]
      const levels = new Float32Array(16)
      const at = [1, 3, 2, 4, 6, 8, 10, 12, 16]
      bars.forEach((b, k) => (levels[at[k] - 1] = b ? amp((b - 8) * 3) : 0))
      const x = wave(levels, { f: hz(o.m) / 2, seconds: o.seconds, sway: 7, speed: o.turn ?? 6.4 })
      for (let i = 0; i < x.length; i++)
        x[i] *= 1 + 0.16 * Math.sin((TAU * (o.turn ?? 6.4) * i) / rate + 1)
      swell(x, 0.004, 0.03)
      mix(x, eq(puff(0.01, 0.0003, 0.008), 'band', 2600, 0.8), 0.5)
      scale(x, 0.5 / peak(x))
      soft(x, 1.8)
      eq(x, 'high', 90, 0.7)
      return eq(x, 'low', 5200, 0.7)
    },
    // The thin organ of a beach band: square-like reeds of three heights and a nervous sway.
    combo(o) {
      const f = hz(o.m)
      const levels = new Float32Array(40)
      for (const [step, a] of o.reeds ?? [
        [1, 1],
        [2, 0.7],
        [4, 0.45],
      ])
        for (let k = 1; k * step <= levels.length; k += 2) levels[k * step - 1] += a / k ** 0.85
      const x = wave(levels, { f, seconds: o.seconds, sway: 14, speed: 6.7 })
      swell(x, 0.003, 0.02)
      mix(x, eq(puff(0.008, 0.0003, 0.006), 'band', 3200, 0.8), 0.3)
      eq(x, 'high', 260, 0.7)
      eq(x, 'peak', 1500, 0.8, 3)
      return eq(x, 'low', 6000, 0.7)
    },
    // A small mouth-blown keyboard: two free reeds that never quite agree.
    reed(o) {
      const f = hz(o.m)
      const levels = Array.from({ length: 28 }, (_, k) => {
        const h = f * (k + 1)
        const nose = Math.exp(-((Math.log2(h / 1700) / 1.1) ** 2))
        return (1 / (k + 1) ** 0.9) * (0.35 + 1.4 * nose) * (k % 2 ? 0.75 : 1)
      })
      const x = wave(levels, { f, seconds: o.seconds, sway: 9, speed: 5.1, after: 0.35 })
      mix(x, wave(levels, { f: f * 1.0032, seconds: o.seconds, sway: 7, speed: 4.7 }), 0.6)
      const air = eq(puff(o.seconds, 0.03, 9), 'band', Math.min(6000, f * 3), 0.7)
      mix(x, air, 0.05)
      return eq(swell(x, 0.028, 0.05), 'low', 5400, 0.7)
    },

    // Five steel strings over a drum head, metal picks close to the bridge.
    banjo(o) {
      const f = hz(o.m)
      const x = course({
        f,
        seconds: o.seconds,
        ring: 1.15 * (220 / f) ** 0.45,
        ringHigh: 0.34,
        high: 5000,
        at: 0.09,
        soft: 3200 + 5200 * o.v,
        width: 0.00014,
        scrape: 0.18,
      })
      const out = box(
        x,
        [
          [310, 3, 0.5],
          [540, 4, 0.9],
          [830, 4, 0.8],
          [1270, 5, 0.6],
          [1950, 5, 0.5],
          [3100, 4, 0.4],
        ],
        { from: 1500, to: 6000, count: 8, high: 0.1, dry: 0.3, id: 'banjo' },
      )
      const head = skin({
        f: 295,
        ring: 0.05,
        seconds: 0.08,
        tones: [
          [1, 1, 1],
          [1.6, 0.5, 0.7],
        ],
      })
      mix(out, head, 0.1 * peak(out))
      return eq(eq(out, 'high', 170, 0.7), 'low', 8600, 0.7)
    },
    // Pairs of steel strings and a small carved box.
    mandolin(o) {
      const f = hz(o.m)
      const x = course(
        {
          f,
          seconds: o.seconds,
          ring: (o.ring ?? 1.9) * (330 / f) ** 0.45,
          ringHigh: o.ring ? 0.06 : 0.42,
          high: 5000,
          at: 0.14,
          soft: 2600 + 5200 * o.v,
          width: 0.0002,
          scrape: 0.3,
          gap: 0.0011,
        },
        [-2, 3],
      )
      const out = box(
        x,
        [
          [195, 7, 0.4],
          [385, 7, 0.7],
          [570, 8, 0.5],
          [880, 8, 0.5],
        ],
        { from: 1200, to: 6500, count: 14, high: 0.16, dry: 0.5, id: 'mandolin' },
      )
      return eq(eq(out, 'high', 180, 0.7), 'low', 9200, 0.7)
    },
    // A steel-string guitar: a big box, a flat pick.
    folk(o) {
      const f = hz(o.m)
      const x = course({
        f,
        seconds: o.seconds,
        ring: 3.2 * (110 / f) ** 0.4,
        ringHigh: 0.5,
        high: 4000,
        at: 0.16,
        soft: 1700 + 3800 * o.v,
        width: 0.0003,
        scrape: 0.22,
        stiff: 0.05,
      })
      const out = box(
        x,
        [
          [101, 9, 0.6],
          [196, 9, 0.6],
          [285, 10, 0.35],
          [410, 9, 0.35],
          [620, 9, 0.3],
        ],
        { from: 900, to: 5200, count: 16, high: 0.15, dry: 0.6, id: 'folk' },
      )
      return eq(eq(out, 'high', 72, 0.7), 'low', 8200, 0.7)
    },
    // A long neck with three pairs of thin steel, struck close to the bridge. `fuzz` is the pedal.
    saz(o) {
      const f = hz(o.m)
      const x = course(
        {
          f,
          seconds: o.seconds,
          ring: 2.1 * (220 / f) ** 0.4,
          ringHigh: 0.5,
          high: 5000,
          at: 0.075,
          soft: 3000 + 5600 * o.v,
          width: 0.00018,
          scrape: 0.32,
          gap: 0.0012,
        },
        [-3, 2],
      )
      // The third pair of the course is an octave higher.
      mix(
        x,
        string({
          f: f * 2.002,
          seconds: o.seconds,
          ring: 1.2,
          ringHigh: 0.3,
          high: 5000,
          at: 0.1,
          soft: 5200,
          width: 0.00016,
          scrape: 0.2,
        }),
        0.3,
        0.0021,
      )
      const out = box(
        x,
        [
          [235, 6, 0.5],
          [430, 6, 0.6],
          [690, 7, 0.5],
          [1080, 7, 0.4],
        ],
        { from: 1400, to: 5600, count: 12, high: 0.14, dry: 0.5, id: 'saz' },
      )
      if (!o.fuzz) return eq(eq(out, 'high', 150, 0.7), 'low', 8200, 0.7)
      eq(eq(out, 'high', 190, 0.7), 'low', 2600, 0.7)
      const k = o.fuzz / peak(out)
      for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * k + 0.25) - 0.245
      eq(eq(out, 'high', 160, 0.7), 'peak', 950, 0.8, 4)
      return eq(eq(out, 'low', 3900, 0.8), 'low', 5200, 0.7)
    },
    // Three strings on a triangle of spruce, played with the bare finger.
    balalaika(o) {
      const f = hz(o.m)
      const x = course(
        {
          f,
          seconds: o.seconds,
          ring: 0.95 * (440 / f) ** 0.4,
          ringHigh: 0.24,
          high: 4000,
          at: 0.12,
          soft: 2800 + 5600 * o.v,
          width: 0.00024,
          scrape: 0.16,
          gap: 0.0016,
        },
        [0, -4, 5],
      )
      const out = box(
        x,
        [
          [280, 6, 0.5],
          [455, 7, 0.8],
          [720, 7, 0.7],
          [1180, 7, 0.5],
        ],
        { from: 1500, to: 5200, count: 12, high: 0.13, dry: 0.42, id: 'balalaika' },
      )
      return eq(eq(out, 'high', 190, 0.7), 'low', 7600, 0.7)
    },
    // Bars of metal over tubes. The first overtone sits two octaves up and is gone at once.
    vibes(o) {
      const f = hz(o.m)
      const x = modes(
        [
          [f, 1, 5.5 * (440 / f) ** 0.5],
          [f * 1.0016, 0.35, 4 * (440 / f) ** 0.5],
          [f * 4.01, 0.32 * o.v, 1.3 * (440 / f) ** 0.5],
          [f * 9.9, 0.14 * o.v, 0.25],
          [f * 17.1, 0.05 * o.v, 0.1],
        ],
        o.seconds,
        touch(1.5 - 0.75 * o.v, 0.05),
      )
      const wood = eq(puff(0.03, 0.0008, 0.018), 'band', 900, 0.8)
      return mix(x, wood, 0.05 * peak(x) * 2)
    },
    // Little steel plates in a wooden box, struck by felt.
    celesta(o) {
      const f = hz(o.m)
      const x = modes(
        [
          [f, 1, 2.6 * (520 / f) ** 0.5],
          [f * 2.756, 0.16 * o.v, 0.8],
          [f * 4.0, 0.1, 0.5],
          [f * 5.404, 0.1 * o.v, 0.35],
          [f * 8.93, 0.05 * o.v, 0.15],
        ],
        o.seconds,
        touch(0.7, 0.08),
      )
      return mix(x, eq(puff(0.02, 0.0006, 0.012), 'band', 1300, 0.9), 0.06 * peak(x) * 2)
    },
    // Bars that lie free: bright, with the uneven overtones of a glockenspiel.
    glock(o) {
      const f = hz(o.m)
      return modes(
        [
          [f, 1, 3 * (1000 / f) ** 0.4],
          [f * 2.756, 0.42, 1.4],
          [f * 5.404, 0.25, 0.5],
          [f * 8.933, 0.14, 0.2],
        ],
        o.seconds,
        touch(0.22, 0.1),
      )
    },

    // ---- drums ----
    kick(o) {
      const x = skin({
        f: o.f ?? 54,
        drop: 1.1,
        fall: 0.014,
        ring: o.ring ?? 0.34,
        seconds: o.seconds,
        tones: [
          [1, 1, 1],
          [1.59, 0.32, 0.4],
          [2.3, 0.16, 0.25],
        ],
      })
      const beater = eq(puff(0.03, 0.0004, 0.012), 'band', o.click ?? 2300, 0.8)
      mix(x, beater, 0.9 * (0.4 + 0.6 * o.v))
      mix(x, eq(puff(0.12, 0.002, 0.09), 'low', 320, 0.7), 0.7)
      soft(x, 1.5)
      return eq(eq(x, 'peak', 330, 1, -5), 'high', 32, 0.8)
    },
    snare(o) {
      const f = o.f ?? 188
      const x = skin({
        f,
        drop: 0.12,
        fall: 0.012,
        ring: 0.22,
        seconds: o.seconds,
        tones: [
          [1, 0.8, 1],
          [1.79, 0.55, 0.7],
          [2.36, 0.3, 0.5],
          [3.1, 0.2, 0.4],
        ],
      })
      const life = 0.16 + 0.12 * o.v
      const wires = puff(o.seconds, 0.0015, life)
      // The wires rattle on the lower head, so they follow its motion at first.
      for (let i = 0; i < wires.length; i++) {
        const t = i / rate
        wires[i] *= 1 + 0.8 * Math.exp(-t * 28) * Math.sin(TAU * f * t) - 0.3 * Math.exp(-t * 300)
      }
      eq(eq(wires, 'high', 1100, 0.7), 'peak', 5200, 0.7, 3)
      eq(wires, 'low', 11500, 0.7)
      mix(x, wires, 0.36 + 0.3 * o.v)
      mix(x, eq(puff(0.02, 0.0002, 0.006), 'band', 3300, 0.7), 1.1 * o.v)
      soft(x, 1.2)
      return eq(x, 'high', 110, 0.7)
    },
    // The stick laid across the drum, hit on the rim.
    rim(o) {
      const j = 1 + white() * 0.01
      const x = modes(
        [
          [402 * j, 0.7, 0.05],
          [815 * j, 1, 0.07],
          [1240 * j, 0.95, 0.085],
          [1730 * j, 0.75, 0.06],
          [2610 * j, 0.6, 0.04],
          [3870 * j, 0.4, 0.03],
          [5400 * j, 0.25, 0.02],
        ],
        o.seconds,
        touch(0.35, 0.6),
      )
      return eq(x, 'high', 240, 0.7)
    },
    // A goblet drum of clay: the open middle, the edge, the finger of the other hand.
    darbuka(o) {
      if (o.hit === 'dum') {
        const x = skin({
          f: 92,
          drop: 0.3,
          fall: 0.018,
          ring: 0.42,
          seconds: o.seconds,
          tones: [
            [1, 1, 1],
            [2.31, 0.3, 0.45],
            [3.6, 0.12, 0.25],
          ],
        })
        mix(x, eq(puff(0.05, 0.0005, 0.018), 'band', 640, 0.8), 0.5)
        return eq(soft(x, 1.2), 'high', 50, 0.7)
      }
      const edge = o.hit === 'tek'
      const base = edge ? 940 : 760
      const x = modes(
        [1, 1.52, 2.1, 2.74, 3.9, 5.3].map((r, k) => [
          base * r * (1 + white() * 0.012),
          1 / (1 + k * 0.5),
          (edge ? 0.17 : 0.09) / (1 + k * 0.25),
        ]),
        o.seconds,
        touch(edge ? 0.22 : 0.4, 0.5),
      )
      mix(x, eq(puff(0.03, 0.0002, edge ? 0.012 : 0.007), 'high', 2600, 0.7), 0.5 * peak(x) * 2)
      return eq(x, 'high', 420, 0.7)
    },
    // A length of steel pipe on a rope, hit with a spanner.
    pipe(o) {
      const f = hz(o.m)
      const x = modes(
        [
          [f, 0.8, 1.5],
          [f * 1.006, 0.6, 1.2],
          [f * 2.72, 1, 0.9],
          [f * 2.745, 0.6, 0.8],
          [f * 5.2, 0.7, 0.45],
          [f * 8.35, 0.45, 0.22],
          [f * 11.9, 0.25, 0.12],
        ],
        o.seconds,
        touch(0.18, 0.6),
      )
      return eq(
        mix(x, eq(puff(0.02, 0.0002, 0.006), 'band', 3400, 0.6), peak(x) * 0.8),
        'high',
        300,
        0.7,
      )
    },
    // A big bronze bell in a tower, with the minor third that every such bell has.
    tower(o) {
      const f = hz(o.m)
      const x = modes(
        [
          [f * 0.5, 0.5, 6],
          [f, 0.8, 4.4],
          [f * 1.004, 0.4, 3.9],
          [f * 1.19, 0.85, 3.2],
          [f * 1.5, 0.35, 2],
          [f * 2, 1, 2.4],
          [f * 2.009, 0.5, 2.1],
          [f * 2.52, 0.4, 1.4],
          [f * 3.01, 0.45, 1.1],
          [f * 4.17, 0.4, 0.8],
          [f * 5.43, 0.25, 0.5],
          [f * 6.8, 0.15, 0.3],
        ],
        o.seconds,
        touch(0.8, 0.2),
      )
      return mix(x, eq(puff(0.05, 0.0006, 0.02), 'band', 1500, 0.7), 0.4 * peak(x))
    },
    // Two little cymbals on two fingers.
    zill(o) {
      const list = [2870, 2925, 5480, 5560, 7350, 9150, 11300].map((f, k) => [
        f * (1 + white() * 0.004),
        [1, 0.8, 0.7, 0.5, 0.4, 0.3, 0.2][k],
        0.9 / (1 + k * 0.28),
      ])
      return modes(list, o.seconds, touch(0.12, 0.4))
    },
    // A strap of small round bells on a horse.
    jingle(o) {
      const out = blank(o.seconds)
      for (let k = 0; k < 16; k++) {
        const base = 2500 + rnd() * 2900
        const list = [1, 1.53, 2.31, 3.05].map((r, i) => [
          base * r * (1 + white() * 0.01),
          (0.5 + rnd()) / (1 + i * 0.5),
          0.12 + 0.24 * rnd(),
        ])
        const late = rnd() ** 1.6 * (0.03 + 0.03 * (1 - o.v))
        mix(out, modes(list, 0.4, touch(0.14, 0.3)), 0.35 + rnd() * 0.65, late)
      }
      return eq(out, 'high', 1900, 0.7)
    },
    // A stick or a stone: hollow wood at the pitch m.
    wood(o) {
      const f = hz(o.m)
      const x = modes(
        [
          [f, 1, 0.11],
          [f * 2.58, 0.55, 0.06],
          [f * 4.72, 0.3, 0.035],
          [f * 7.1, 0.15, 0.02],
        ],
        o.seconds,
        touch(0.5, 0.35),
      )
      return eq(x, 'high', 180, 0.7)
    },
    // Wires stroked over a drum head, or let fall on it.
    brush(o) {
      const long = o.long ?? 0
      const x = puff(o.seconds, long ? 0.05 : 0.002, long ? 0.34 : 0.11 + 0.06 * o.v)
      eq(eq(x, 'high', 900, 0.7), 'peak', 3600, 0.6, 4)
      eq(x, 'low', 9500, 0.7)
      if (!long)
        mix(
          x,
          skin({
            f: 190,
            ring: 0.12,
            seconds: 0.2,
            tones: [
              [1, 1, 1],
              [1.8, 0.4, 0.7],
            ],
          }),
          0.3,
        )
      return x
    },
    // Small cymbals, closed, half open or shut by the foot.
    hat(o) {
      const wide = o.open ?? 0
      const x = plate({
        count: 150,
        from: 380,
        to: 15500,
        centre: 8200,
        spread: 1.35,
        ring: wide ? 1.1 * wide : 0.1 + 0.05 * o.v,
        fall: wide ? 0.42 : 0.3,
        rise: wide ? 0.006 : 0.0022,
        stick: 1.3 * o.v,
        seconds: o.seconds,
      })
      const air = eq(puff(o.seconds, 0.0006, wide ? 0.55 * wide : 0.055), 'high', 7200, 0.7)
      scale(x, 1 / peak(x))
      mix(x, air, wide ? 0.2 : 0.32)
      return eq(eq(x, 'high', o.v > 0.6 ? 900 : 2200, 0.7), 'low', 13500, 0.6)
    },
    foot(o) {
      const x = plate({
        count: 110,
        from: 700,
        to: 12000,
        centre: 5200,
        spread: 1.2,
        ring: 0.075,
        fall: 0.2,
        rise: 0.007,
        seconds: o.seconds,
      })
      return eq(x, 'high', 700, 0.7)
    },
    ride(o) {
      const x = plate({
        count: 240,
        from: 290,
        to: 14500,
        centre: 5200,
        spread: 1.7,
        ring: 3.4,
        fall: 0.62,
        rise: 0.0045,
        stick: 5 * o.v,
        seconds: o.seconds,
      })
      scale(x, 1 / peak(x))
      const ping = modes(
        [
          [2870, 0.7, 0.35],
          [3390, 0.9, 0.28],
          [4310, 0.8, 0.24],
          [5620, 0.6, 0.16],
          [7480, 0.4, 0.1],
        ],
        o.seconds,
        touch(0.12, 0.3),
      )
      mix(x, ping, 0.55 / peak(ping))
      return eq(eq(x, 'high', 420, 0.7), 'shelf', 9000, 0.7, -3)
    },
    crash(o) {
      const x = plate({
        count: 300,
        from: 260,
        to: 15500,
        centre: 5600,
        spread: 1.9,
        ring: 2.7,
        fall: 0.5,
        rise: 0.011,
        stick: 1.5,
        seconds: o.seconds,
      })
      scale(x, 1 / peak(x))
      mix(x, eq(puff(o.seconds, 0.004, 1.1), 'high', 5200, 0.6), 0.2)
      return eq(x, 'high', 330, 0.7)
    },
    tom(o) {
      const f = hz(o.m)
      const x = skin({
        f,
        drop: 0.32,
        fall: 0.035,
        ring: 0.62 * (100 / f) ** 0.3,
        seconds: o.seconds,
        tones: [
          [1, 1, 1],
          [1.59, 0.45, 0.55],
          [2.14, 0.24, 0.42],
          [2.65, 0.14, 0.3],
          [3.5, 0.08, 0.2],
        ],
      })
      mix(x, eq(puff(0.03, 0.0004, 0.014), 'band', 2900, 0.7), 0.4 + 0.7 * o.v)
      mix(x, eq(puff(0.2, 0.003, 0.16), 'band', f * 3.2, 0.7), 0.25)
      return eq(soft(x, 1.3), 'high', 45, 0.7)
    },
    clap(o) {
      const out = blank(o.seconds)
      for (let who = 0; who < 4; who++) {
        const f = 950 + rnd() * 900
        const late = who * 0.004 + rnd() * 0.013
        for (const [t, a] of [
          [0, 0.7],
          [0.008 + rnd() * 0.004, 0.8],
          [0.018 + rnd() * 0.005, 1],
        ])
          mix(out, eq(puff(0.12, 0.0004, t > 0.015 ? 0.085 : 0.018), 'band', f, 1.5), a, late + t)
      }
      mix(out, eq(puff(o.seconds, 0.012, 0.2), 'band', 1500, 0.6), 0.09)
      return eq(out, 'high', 480, 0.7)
    },
    // A frame with pairs of small plates that strike one after another.
    tamb(o) {
      const out = blank(o.seconds)
      const thud = skin({ f: 330, ring: 0.06, seconds: 0.1, tones: [[1, 0.35, 1]] })
      mix(out, thud, 0.5 * o.v)
      for (let k = 0; k < 11; k++) {
        const base = 3900 + rnd() * 1500
        const list = [1, 1.37, 1.84, 2.21, 2.75].map(r => [
          base * r * (1 + white() * 0.03),
          0.4 + rnd(),
          0.09 + 0.16 * rnd(),
        ])
        const late = rnd() ** 1.7 * (0.035 + 0.02 * (1 - o.v))
        mix(out, modes(list, 0.3, touch(0.1, 0.5)), 0.4 + rnd() * 0.6, late)
      }
      return eq(out, 'high', 2400, 0.7)
    },
    // The bell of a bicycle: a steel cup and the rattle of its little wheel.
    bell(o) {
      const f = hz(o.m)
      const list = [
        [f, 1, 1.5],
        [f * 1.004, 0.8, 1.2],
        [f * 2.41, 0.7, 0.8],
        [f * 2.43, 0.5, 0.6],
        [f * 4.13, 0.4, 0.4],
        [f * 6.02, 0.25, 0.22],
      ]
      const out = blank(o.seconds)
      for (let k = 0; k < 5; k++)
        mix(
          out,
          modes(list, o.seconds, touch(0.16, 0.4)),
          0.5 + 0.5 * rnd(),
          k * 0.021 + rnd() * 0.004,
        )
      return eq(out, 'high', 900, 0.7)
    },
    // Seeds in a gourd: many small knocks that thin out.
    shaker(o) {
      const out = blank(o.seconds)
      const up = 0.022 + 0.02 * (1 - o.v)
      for (let i = 0; i < out.length; i++) {
        const t = i / rate
        const e = t < up ? (t / up) ** 1.6 : Math.exp(-(t - up) * 46)
        out[i] = rnd() < 0.34 ? white() * e : 0
      }
      const low = eq(out.slice(), 'band', 3400, 1.6)
      eq(out, 'band', 7300, 1.1)
      return eq(mix(out, low, 0.55), 'high', 1800, 0.7)
    },
  }

  // ---- rooms ----
  function fft(re, im, back) {
    const n = re.length
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1
      for (; j & bit; bit >>= 1) j ^= bit
      j ^= bit
      if (i < j) {
        ;[re[i], re[j]] = [re[j], re[i]]
        ;[im[i], im[j]] = [im[j], im[i]]
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const w = ((back ? 1 : -1) * TAU) / len
      const half = len >> 1
      const cr = Float64Array.from({ length: half }, (_, k) => Math.cos(w * k))
      const ci = Float64Array.from({ length: half }, (_, k) => Math.sin(w * k))
      for (let i = 0; i < n; i += len)
        for (let k = 0; k < half; k++) {
          const a = i + k
          const b = a + half
          const xr = re[b] * cr[k] - im[b] * ci[k]
          const xi = re[b] * ci[k] + im[b] * cr[k]
          re[b] = re[a] - xr
          im[b] = im[a] - xi
          re[a] += xr
          im[a] += xi
        }
    }
  }
  /** A spring tank: high notes travel slower along the wire, so every echo becomes a chirp. */
  function spring(seconds, side) {
    const n = 2 ** Math.ceil(Math.log2(seconds * rate * 1.6))
    const re = new Float64Array(n)
    const im = new Float64Array(n)
    const top = TAU * 4100
    const wires = side ? [0.0331, 0.0412] : [0.0372, 0.0443]
    for (let k = 1; k < n / 2; k++) {
      const w = (TAU * k * rate) / n
      if (w >= top * 0.985) continue
      const f = w / TAU
      const edge = Math.min(1, (top - w) / (top * 0.16)) * Math.min(1, f / 130)
      for (const T of wires) {
        const phase = T * top * Math.asin(w / top)
        const loss = 0.76 - 0.2 * (f / 4100)
        const cr = loss * Math.cos(phase)
        const ci = -loss * Math.sin(phase)
        // The sum of all echoes: q + q^2 + q^3 …
        const dr = 1 - cr
        const di = -ci
        const m = dr * dr + di * di
        re[k] += (edge * (cr * dr + ci * di)) / m
        im[k] += (edge * (ci * dr - cr * di)) / m
      }
      re[n - k] = re[k]
      im[n - k] = -im[k]
    }
    fft(re, im, true)
    return Float32Array.from(re.subarray(0, Math.ceil(seconds * rate)))
  }
  /** A room: first walls, then a tail that loses its highs. */
  function space({ seconds, size = 1, bright = 6000 }, side) {
    const out = blank(seconds)
    const k = Math.log(1000) / seconds
    let lp = 0
    const start = Math.round(0.011 * size * rate)
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / rate
      const f = bright * Math.exp(-t * (1.4 / seconds)) + 500
      lp += (1 - Math.exp((-TAU * f) / rate)) * (white() - lp)
      out[i] = lp * Math.exp(-t * k) * Math.min(1, t / (0.012 * size)) * (bright / f) ** 0.25
    }
    const walls = [0.0071, 0.0113, 0.0167, 0.0211, 0.0274, 0.0331, 0.0419]
    walls.forEach((t, i) => {
      const at = Math.round((t * size + (side ? 0.0011 : 0) + rnd() * 0.0012) * rate)
      if (at < out.length) out[at] += (i % 2 ? -1 : 1) * 1.6 * 0.82 ** i
    })
    return eq(eq(out, 'high', 170, 0.7), 'low', bright, 0.6)
  }

  return {
    /** One sound: { voice, m, v, seconds, take }. The strongest 50 ms always come out equally loud. */
    make(o) {
      seed(`${o.voice} ${o.m ?? 0} ${o.take ?? 0} ${(o.v ?? 0.7) > 0.6 ? 1 : 0}`)
      return finish(voices[o.voice]({ v: 0.7, m: 60, take: 0, ...o }), o.fade)
    },
    /** The echo of a place, two sides, each with the energy one. */
    room(o) {
      return [0, 1].map(side => {
        seed(o.kind + side)
        const x = o.kind === 'spring' ? spring(o.seconds, side) : space(o, side)
        const n = Math.ceil(rate * 0.04)
        for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n
        return scale(x, 1 / Math.sqrt(x.reduce((s, v) => s + v * v, 1e-12)))
      })
    },
    voices: Object.keys(voices),
  }
}
