// What one hears of the survival rule: three beeps before the road closes,
// small wheels that roll, boards that knock together when they stop, the drone,
// and a motor that runs down when the own rover is out.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

export function noise(context, out, volume) {
  const master = context.createGain()
  master.gain.value = 1
  master.connect(out)
  let hiss = null // made for the first race with this rule
  let roll = null
  let buzz = null
  const last = { roll: -1, buzz: -1 }

  function sand() {
    if (hiss) return hiss
    hiss = context.createBuffer(1, context.sampleRate, context.sampleRate)
    const data = hiss.getChannelData(0)
    let a = 77
    for (let i = 0; i < data.length; i++) {
      a = (Math.imul(a, 1664525) + 1013904223) | 0
      data[i] = a / 2147483648
    }
    return hiss
  }
  /** A tone or a piece of noise that ends by itself. */
  function short({ from, to = from, time, gain, type = 'sine', wait = 0, band, q = 1 }) {
    const loud = gain * volume()
    if (loud < 0.0005 || context.state !== 'running') return
    const at = context.currentTime + wait
    const env = context.createGain()
    env.gain.setValueAtTime(0.0001, at)
    env.gain.exponentialRampToValueAtTime(loud, at + 0.006)
    env.gain.exponentialRampToValueAtTime(0.0001, at + time)
    env.connect(master)
    let source
    if (from) {
      source = context.createOscillator()
      source.type = type
      source.frequency.setValueAtTime(from, at)
      if (to !== from) source.frequency.exponentialRampToValueAtTime(to, at + time)
    } else {
      source = context.createBufferSource()
      source.buffer = sand()
      source.loop = true
    }
    if (band) {
      const filter = context.createBiquadFilter()
      filter.type = from ? 'lowpass' : 'bandpass'
      filter.frequency.value = band
      filter.Q.value = q
      source.connect(filter).connect(env)
    } else source.connect(env)
    source.start(at)
    source.stop(at + time + 0.02)
  }
  /** Sounds that go on: only their loudness changes. */
  function hold(build) {
    const env = context.createGain()
    env.gain.value = 0
    env.connect(master)
    build(env)
    return env
  }
  function set(name, node, value) {
    if (Math.abs(value - last[name]) < 0.004 && (value > 0 || last[name] === 0)) return
    last[name] = value
    node.gain.setTargetAtTime(value, context.currentTime, 0.06)
  }
  return {
    beeps() {
      for (let k = 0; k < 3; k++) {
        const wait = k * 0.667
        short({ from: 988, time: 0.13, gain: 0.05, type: 'square', wait, band: 2600 })
        short({ from: 1976, time: 0.1, gain: 0.014, wait })
      }
    },
    /** near: 0..1 loudness of the barriers that roll now. fly: the same for the drone. */
    update(near, fly) {
      if (near > 0 || roll) {
        roll ??= hold(env => {
          for (const [f, q, g] of [
            [210, 1.1, 0.5],
            [1450, 2.6, 0.16],
          ]) {
            const s = context.createBufferSource()
            s.buffer = sand()
            s.loop = true
            s.playbackRate.value = f > 900 ? 0.61 : 0.5
            const b = context.createBiquadFilter()
            b.type = 'bandpass'
            b.frequency.value = f
            b.Q.value = q
            const v = context.createGain()
            v.gain.value = g
            s.connect(b).connect(v).connect(env)
            s.start()
          }
        })
        set('roll', roll, clamp(near) * 0.5 * volume())
      }
      if (fly > 0 || buzz) {
        buzz ??= hold(env => {
          const b = context.createBiquadFilter()
          b.type = 'lowpass'
          b.frequency.value = 900
          b.connect(env)
          for (const f of [173, 181, 346]) {
            const s = context.createOscillator()
            s.type = 'sawtooth'
            s.frequency.value = f
            const v = context.createGain()
            v.gain.value = f > 300 ? 0.12 : 0.24
            s.connect(v).connect(b)
            s.start()
          }
        })
        set('buzz', buzz, clamp(fly) * 0.16 * volume())
      }
    },
    /** Boards that stop near by. */
    knock(near) {
      short({ time: 0.09, gain: 0.22 * near, band: 1150, q: 0.9 })
      short({ from: 150, to: 70, time: 0.13, gain: 0.16 * near })
    },
    /** The own rover is out. */
    down() {
      short({ from: 330, to: 38, time: 0.95, gain: 0.13, type: 'sawtooth', band: 900 })
      short({ from: 165, to: 30, time: 1.1, gain: 0.12, wait: 0.05 })
    },
    /** Two are left. */
    two() {
      for (const [k, f] of [392, 523, 784].entries())
        short({ from: f, time: 0.24, gain: 0.07, type: 'triangle', wait: k * 0.11 })
    },
    stop() {
      master.disconnect()
    },
  }
}
