// A small audio context for tests of the rover music: it notes every call and computes the sound
// afterwards, one node after the other. Only the nodes that the music uses. Time stands still
// until the test moves `currentTime`, so a whole race can be scheduled without waiting.
class Param {
  constructor(context, value) {
    this.context = context
    this.first = this.value0 = value
    this.events = []
    this.inputs = []
  }
  get value() {
    return this.at(this.context.currentTime)
  }
  set value(v) {
    if (this.context.currentTime > 0) this.setValueAtTime(v, this.context.currentTime)
    else this.first = v
  }
  add(e) {
    for (const v of [e.v, e.t, e.k ?? 0])
      if (!Number.isFinite(v)) throw TypeError('An audio value is not a number.')
    if (e.t < 0) throw RangeError('An audio time is negative.')
    let i = this.events.length
    while (i && this.events[i - 1].t > e.t) i--
    this.events.splice(i, 0, e)
    return this
  }
  setValueAtTime(v, t) {
    return this.add({ kind: 'set', v, t })
  }
  linearRampToValueAtTime(v, t) {
    return this.add({ kind: 'line', v, t })
  }
  setTargetAtTime(v, t, k) {
    return this.add({ kind: 'aim', v, t: Math.max(t, this.context.currentTime), k })
  }
  cancelScheduledValues(t) {
    this.events = this.events.filter(e => e.t < t)
    return this
  }
  /** The value at one time, by walking through the events. */
  at(time) {
    let v = this.first
    let from = 0
    let aim = null
    const run = t =>
      aim ? aim.v + (v - aim.v) * (aim.k > 0 ? Math.exp(-(t - from) / aim.k) : 0) : v
    for (let i = 0; i < this.events.length; i++) {
      const e = this.events[i]
      if (e.kind === 'line') {
        const a = run(from)
        if (time < e.t) return a + ((e.v - a) * (time - from)) / (e.t - from || 1)
        v = e.v
        aim = null
      } else {
        if (e.t > time) break
        v = e.kind === 'set' ? e.v : run(e.t)
        aim = e.kind === 'aim' ? e : null
      }
      from = e.t
    }
    return run(time)
  }
  /** Values for samples a..b, or one number when nothing moves. */
  range(a, b) {
    const rate = this.context.sampleRate
    const inputs = this.inputs.map(n => n.sound()).filter(Boolean)
    if (!this.events.length && !inputs.length) return this.first
    const out = new Float32Array(b - a)
    let v = this.first
    let from = 0
    let aim = null
    let i = 0
    let line = null
    const E = this.events
    const step = t => {
      while (i < E.length && E[i].t <= t) {
        const e = E[i++]
        if (e.kind === 'line') v = e.v
        else if (e.kind === 'set') v = e.v
        else if (aim) v = aim.v + (v - aim.v) * (aim.k > 0 ? Math.exp(-(e.t - from) / aim.k) : 0)
        aim = e.kind === 'aim' ? e : null
        from = e.t
      }
      line = i < E.length && E[i].kind === 'line' ? E[i] : null
    }
    for (let n = a; n < b; n++) {
      const t = n / rate
      if (i < E.length && E[i].t <= t) step(t)
      else if (n === a) step(t)
      if (line) out[n - a] = v + ((line.v - v) * (t - from)) / (line.t - from)
      else if (aim) {
        // Fill up to the next event in one go.
        const end = Math.min(b, Math.max(n + 1, i < E.length ? Math.ceil(E[i].t * rate) : b))
        const q = aim.k > 0 ? Math.exp(-1 / (rate * aim.k)) : 0
        let d = (v - aim.v) * (aim.k > 0 ? Math.exp(-(t - from) / aim.k) : 0)
        for (; n < end; n++, d *= q) out[n - a] = aim.v + d
        n--
      } else out[n - a] = v
    }
    for (const s of inputs)
      for (let n = Math.max(a, s.a); n < Math.min(b, s.b); n++) out[n - a] += s.ch[0][n - s.a]
    return out
  }
}
const value = (p, i) => (typeof p === 'number' ? p : p[i])

class Node {
  constructor(context) {
    this.context = context
    this.inputs = []
  }
  connect(to) {
    to.inputs.push(this)
    return to
  }
  disconnect(from) {
    if (from) from.inputs = from.inputs.filter(x => x !== this)
  }
  /** All inputs added up: { a, b, ch } with samples a..b. */
  input() {
    const parts = this.inputs.map(n => n.sound()).filter(Boolean)
    if (!parts.length) return null
    const a = Math.min(...parts.map(p => p.a))
    const b = Math.max(...parts.map(p => p.b))
    const wide = Math.max(...parts.map(p => p.ch.length))
    const ch = Array.from({ length: wide }, () => new Float32Array(b - a))
    for (const p of parts)
      for (let c = 0; c < wide; c++) {
        const from = p.ch[Math.min(c, p.ch.length - 1)]
        const to = ch[c]
        for (let i = 0, o = p.a - a; i < from.length; i++) to[i + o] += from[i]
      }
    return { a, b, ch }
  }
  sound() {
    if (this.done === undefined) this.done = this.make() ?? null
    return this.done
  }
  make() {
    return this.input()
  }
}
class Gain extends Node {
  constructor(c) {
    super(c)
    this.gain = new Param(c, 1)
  }
  make() {
    const s = this.input()
    if (!s) return null
    const g = this.gain.range(s.a, s.b)
    if (typeof g === 'number' && !g) return null
    for (const x of s.ch) for (let i = 0; i < x.length; i++) x[i] *= value(g, i)
    return s
  }
}
class Source extends Node {
  constructor(c) {
    super(c)
    this.playbackRate = new Param(c, 1)
    this.loop = false
    this.until = Infinity
  }
  start(t = 0) {
    this.from = Math.max(t, this.context.currentTime)
  }
  stop(t = 0) {
    this.until = Math.max(t, this.context.currentTime)
  }
  make() {
    if (this.from === undefined || this.until <= this.from) return null
    const { sampleRate: rate, size } = this.context
    const data = this.buffer.data[0]
    const a = Math.ceil(this.from * rate)
    let b = Math.min(size, Math.ceil(this.until * rate))
    if (!this.loop) b = Math.min(b, a + Math.ceil(data.length * 1.6))
    if (b <= a) return null
    const speed = this.playbackRate.range(a, b)
    const out = new Float32Array(b - a)
    let at = 0
    let end = b - a
    const n = data.length
    const step = this.buffer.sampleRate / rate
    for (let i = 0; i < out.length; i++) {
      if (this.loop) at %= n
      const k = Math.floor(at)
      if (k + 1 >= n && !this.loop) {
        end = i
        break
      }
      out[i] = data[k] + (data[(k + 1) % n] - data[k]) * (at - k)
      at += value(speed, i) * step
    }
    return { a, b: a + end, ch: [end < out.length ? out.subarray(0, end) : out] }
  }
}
class Oscillator extends Node {
  constructor(c) {
    super(c)
    this.frequency = new Param(c, 440)
    this.detune = new Param(c, 0)
    this.wave = [0, 1]
    this.until = Infinity
  }
  setPeriodicWave(w) {
    this.wave = w.imag
  }
  start(t = 0) {
    this.from = t
  }
  stop(t = 0) {
    this.until = Math.max(t, this.context.currentTime)
  }
  make() {
    if (this.from === undefined) return null
    const { sampleRate: rate, size } = this.context
    const a = Math.ceil(this.from * rate)
    const b = Math.min(size, Math.ceil(this.until * rate))
    const f = this.frequency.range(a, b)
    const d = this.detune.range(a, b)
    const out = new Float32Array(Math.max(0, b - a))
    let phase = 0
    for (let i = 0; i < out.length; i++) {
      for (let k = 1; k < this.wave.length; k++) out[i] += this.wave[k] * Math.sin(phase * k)
      phase += (2 * Math.PI * value(f, i) * 2 ** (value(d, i) / 1200)) / rate
      if (phase > 1e4) phase %= 2 * Math.PI
    }
    return { a, b, ch: [out] }
  }
}
class Filter extends Node {
  constructor(c) {
    super(c)
    this.type = 'lowpass'
    this.frequency = new Param(c, 350)
    this.Q = new Param(c, 1)
    this.gain = new Param(c, 0)
  }
  make() {
    const s = this.input()
    if (!s) return null
    const rate = this.context.sampleRate
    const f = this.frequency.range(s.a, s.b)
    const q = this.Q.at(s.a / rate)
    const g = this.gain.at(s.a / rate)
    const set = freq => {
      const w = (2 * Math.PI * Math.min(freq, rate * 0.499)) / rate
      const c = Math.cos(w)
      const A = 10 ** (g / 40)
      // Low and high pass read Q in decibels.
      const al =
        Math.sin(w) /
        (2 * (this.type === 'lowpass' || this.type === 'highpass' ? 10 ** (q / 20) : q))
      const r = 2 * Math.sqrt(A) * (Math.sin(w) / 2) * Math.SQRT2
      const p = {
        lowpass: () => [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al],
        highpass: () => [(1 + c) / 2, -1 - c, (1 + c) / 2, 1 + al, -2 * c, 1 - al],
        bandpass: () => [al, 0, -al, 1 + al, -2 * c, 1 - al],
        allpass: () => [1 - al, -2 * c, 1 + al, 1 + al, -2 * c, 1 - al],
        peaking: () => [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A],
        highshelf: () => [
          A * (A + 1 + (A - 1) * c + r),
          -2 * A * (A - 1 + (A + 1) * c),
          A * (A + 1 + (A - 1) * c - r),
          A + 1 - (A - 1) * c + r,
          2 * (A - 1 - (A + 1) * c),
          A + 1 - (A - 1) * c - r,
        ],
        lowshelf: () => [
          A * (A + 1 - (A - 1) * c + r),
          2 * A * (A - 1 - (A + 1) * c),
          A * (A + 1 - (A - 1) * c - r),
          A + 1 + (A - 1) * c + r,
          -2 * (A - 1 + (A + 1) * c),
          A + 1 + (A - 1) * c - r,
        ],
      }[this.type]()
      return p.map(v => v / p[3])
    }
    for (const x of s.ch) {
      let [b0, b1, b2, , a1, a2] = set(value(f, 0))
      let x1 = 0
      let x2 = 0
      let y1 = 0
      let y2 = 0
      for (let i = 0; i < x.length; i++) {
        if (i % 32 === 0 && typeof f !== 'number' && f[i] !== f[i - 32])
          [b0, b1, b2, , a1, a2] = set(f[i])
        const v = x[i]
        const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2 = x1
        x1 = v
        y2 = y1
        x[i] = y1 = Math.abs(y) < 1e-20 ? 0 : y
      }
    }
    return s
  }
}
class Panner extends Node {
  constructor(c) {
    super(c)
    this.pan = new Param(c, 0)
  }
  make() {
    const s = this.input()
    if (!s) return null
    const p = this.pan.at(s.a / this.context.sampleRate)
    if (s.ch.length === 1) {
      const x = ((p + 1) * Math.PI) / 4
      const [l, r] = [Math.cos(x), Math.sin(x)]
      return { ...s, ch: [s.ch[0].map(v => v * l), s.ch[0].map(v => v * r)] }
    }
    const x = ((p <= 0 ? p + 1 : p) * Math.PI) / 2
    const [g1, g2] = [Math.cos(x), Math.sin(x)]
    const [l, r] = s.ch
    for (let i = 0; i < l.length; i++)
      if (p <= 0) {
        l[i] += r[i] * g1
        r[i] *= g2
      } else {
        r[i] += l[i] * g2
        l[i] *= g1
      }
    return s
  }
}
class Shaper extends Node {
  make() {
    const s = this.input()
    if (!s) return null
    const c = this.curve
    const n = c.length - 1
    for (const x of s.ch)
      for (let i = 0; i < x.length; i++) {
        const v = Math.max(0, Math.min(n, ((x[i] + 1) / 2) * n))
        const k = Math.min(n - 1, Math.floor(v))
        x[i] = c[k] + (c[k + 1] - c[k]) * (v - k)
      }
    return s
  }
}
class Compressor extends Node {
  constructor(c) {
    super(c)
    for (const [k, v] of [
      ['threshold', -24],
      ['knee', 30],
      ['ratio', 12],
      ['attack', 0.003],
      ['release', 0.25],
    ])
      this[k] = new Param(c, v)
  }
  make() {
    const s = this.input()
    if (!s) return null
    const rate = this.context.sampleRate
    const [t, knee, ratio] = [this.threshold.first, this.knee.first, this.ratio.first]
    // The curve of the standard: straight below the threshold, a soft knee, then 1 / ratio.
    const curve = x => {
      if (x < t) return x
      if (x < t + knee) return x + ((1 / ratio - 1) * (x - t) ** 2) / (2 * knee)
      return t + knee / 2 + (x - t - knee / 2) / ratio
    }
    const makeup = 10 ** ((-curve(0) * 0.6) / 20)
    const up = Math.exp(-1 / (rate * Math.max(1e-4, this.attack.first)))
    const down = Math.exp(-1 / (rate * this.release.first))
    const ahead = Math.round(rate * 0.006)
    const n = s.ch[0].length
    const g = new Float32Array(n)
    let e = 0 // reduction in dB, never above 0
    for (let i = 0; i < n; i++) {
      let p = 1e-6
      for (const x of s.ch) p = Math.max(p, Math.abs(x[i]))
      const want = p > 1e-4 ? Math.min(0, curve(20 * Math.log10(p)) - 20 * Math.log10(p)) : 0
      e = want + (e - want) * (want < e ? up : down)
      g[i] = 10 ** (e / 20) * makeup
    }
    return {
      a: s.a,
      b: s.b,
      ch: s.ch.map(x => Float32Array.from(x, (_, i) => (i < ahead ? 0 : x[i - ahead] * g[i]))),
    }
  }
}
export function fft(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      let t = re[i]
      re[i] = re[j]
      re[j] = t
      t = im[i]
      im[i] = im[j]
      im[j] = t
    }
  }
  for (let half = 1; half < n; half <<= 1) {
    const w = -Math.PI / half
    const cr = new Float64Array(half)
    const ci = new Float64Array(half)
    for (let k = 0; k < half; k++) {
      cr[k] = Math.cos(w * k)
      ci[k] = Math.sin(w * k)
    }
    for (let i = 0; i < n; i += half * 2)
      for (let k = 0, a = i, b = i + half; k < half; k++, a++, b++) {
        const xr = re[b] * cr[k] - im[b] * ci[k]
        const xi = re[b] * ci[k] + im[b] * cr[k]
        re[b] = re[a] - xr
        im[b] = im[a] - xi
        re[a] += xr
        im[a] += xi
      }
  }
}
class Convolver extends Node {
  set buffer(b) {
    // As browsers do.
    if (b.sampleRate !== this.context.sampleRate) throw Error('The rate of the echo is wrong.')
    this.answer = b
  }
  get buffer() {
    return this.answer
  }
  make() {
    const s = this.input()
    if (!s) return null
    const walls = this.buffer.data
    const len = walls[0].length
    const n = 2 ** Math.ceil(Math.log2(len * 2.5))
    const hop = n - len
    const total = s.b - s.a
    const size = Math.min(this.context.size - s.a, total + len)
    const mono = s.ch[1] ? s.ch[0].map((v, i) => (v + s.ch[1][i]) / 2) : s.ch[0]
    // Two real answers of the room ride in one complex spectrum.
    const hr = new Float64Array(n)
    const hi = new Float64Array(n)
    hr.set(walls[0])
    hi.set(walls[1] ?? walls[0])
    fft(hr, hi)
    const ch = [new Float32Array(size), new Float32Array(size)]
    for (let at = 0; at < total; at += hop) {
      const re = new Float64Array(n)
      const im = new Float64Array(n)
      re.set(mono.subarray(at, Math.min(total, at + hop)))
      fft(re, im)
      for (let k = 0; k < n; k++) {
        const r = re[k] * hr[k] - im[k] * hi[k]
        // Conjugate, so that a forward transform goes back.
        im[k] = -(re[k] * hi[k] + im[k] * hr[k])
        re[k] = r
      }
      fft(re, im)
      for (let k = 0; k < n && at + k < size; k++) {
        ch[0][at + k] += re[k] / n
        ch[1][at + k] -= im[k] / n
      }
    }
    return { a: s.a, b: s.a + size, ch: walls[1] ? ch : [ch[0]] }
  }
}

export class TestContext {
  constructor(seconds, sampleRate = 48000) {
    this.sampleRate = sampleRate
    this.size = Math.ceil(seconds * sampleRate)
    this.currentTime = 0
    this.state = 'running'
    this.destination = new Node(this)
  }
  createGain() {
    return new Gain(this)
  }
  createBuffer(channels, length, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length))
    return {
      data,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: k => data[k],
      copyToChannel: (x, k) => data[k].set(x),
    }
  }
  createBufferSource() {
    return new Source(this)
  }
  createOscillator() {
    return new Oscillator(this)
  }
  createPeriodicWave(real, imag) {
    const top = Math.max(
      ...Array.from({ length: 64 }, (_, i) =>
        Math.abs(imag.reduce((s, a, k) => s + a * Math.sin((k * i * Math.PI) / 32), 0)),
      ),
    )
    return { imag: Array.from(imag, a => a / top) }
  }
  createBiquadFilter() {
    return new Filter(this)
  }
  createStereoPanner() {
    return new Panner(this)
  }
  createWaveShaper() {
    return new Shaper(this)
  }
  createDynamicsCompressor() {
    return new Compressor(this)
  }
  createConvolver() {
    return new Convolver(this)
  }
  /** Everything that reached the loudspeaker: [left, right]. */
  render() {
    const s = this.destination.input()
    const out = [new Float32Array(this.size), new Float32Array(this.size)]
    if (s) out.forEach((x, k) => x.set((s.ch[k] ?? s.ch[0]).subarray(0, this.size - s.a), s.a))
    return out
  }
}
