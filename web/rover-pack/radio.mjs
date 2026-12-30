// Effects made in the browser: turbo, cells, horns, thunder. The songs are in music.mjs.
const note = n => 440 * 2 ** ((n - 69) / 12)

export function radio(context, destination, settings) {
  const out = context.createGain()
  out.gain.value = 1
  out.connect(destination)
  const sfx = context.createGain()
  sfx.gain.value = 0.5
  sfx.connect(out)
  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
  const data = noise.getChannelData(0)
  let seed = 1
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    data[i] = seed / 2147483648
  }

  function env(gain, t, peak, attack, hold, release) {
    gain.setValueAtTime(0.0001, t)
    gain.linearRampToValueAtTime(peak, t + attack)
    gain.setValueAtTime(peak, t + attack + hold)
    gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release)
  }
  function voice(to, t, type, from, end, slide, peak, attack, hold, release, cut, extra = 0) {
    const osc = context.createOscillator()
    const gain = context.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, t)
    if (end !== from) osc.frequency.exponentialRampToValueAtTime(end, t + slide)
    if (extra) osc.detune.value = extra
    env(gain.gain, t, peak, attack, hold, release)
    let node = osc
    if (cut) {
      const f = context.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.setValueAtTime(cut * 2.4, t)
      f.frequency.exponentialRampToValueAtTime(cut, t + 0.14)
      f.Q.value = 4
      osc.connect(f)
      node = f
    }
    node.connect(gain).connect(to)
    osc.start(t)
    osc.stop(t + attack + hold + release + 0.02)
    osc.onended = () => gain.disconnect()
    return gain
  }
  function hiss(to, t, kind, freq, q, peak, release, end = freq, attack = 0.002) {
    const source = context.createBufferSource()
    source.buffer = noise
    source.loop = true
    const f = context.createBiquadFilter()
    f.type = kind
    f.frequency.setValueAtTime(freq, t)
    if (end !== freq) f.frequency.exponentialRampToValueAtTime(end, t + attack + release)
    f.Q.value = q
    const gain = context.createGain()
    env(gain.gain, t, peak, attack, 0, release)
    source.connect(f).connect(gain).connect(to)
    source.start(t, (t * 7.13) % 0.9)
    source.stop(t + attack + release + 0.02)
    source.onended = () => gain.disconnect()
  }

  function apply() {
    const s = settings()
    sfx.gain.setTargetAtTime(s.muted ? 0 : 0.62 * s.effects, context.currentTime, 0.02)
  }

  const cues = {
    turbo: t => {
      hiss(sfx, t, 'bandpass', 380, 1.2, 0.5, 0.65, 3800, 0.05)
      voice(sfx, t, 'sawtooth', 92, 240, 0.35, 0.16, 0.03, 0.2, 0.35, 900)
    },
    launch: t => {
      cues.turbo(t)
      ;[0, 7, 12].forEach((n, k) =>
        voice(
          sfx,
          t + k * 0.05,
          'square',
          note(69 + n),
          note(69 + n),
          0,
          0.07,
          0.003,
          0.05,
          0.2,
          2400,
        ),
      )
    },
    cell: (t, n = 0) => {
      const f = note(76 + [0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, n)])
      voice(sfx, t, 'triangle', f, f * 1.5, 0.05, 0.2, 0.002, 0.03, 0.12)
    },
    nut: t =>
      [0, 4, 7, 12, 16].forEach((n, k) =>
        voice(
          sfx,
          t + k * 0.055,
          'triangle',
          note(81 + n),
          note(81 + n),
          0,
          0.18,
          0.002,
          0.04,
          0.45,
        ),
      ),
    bank: (t, n = 1) => {
      for (let k = 0; k < Math.min(5, n + 1); k++)
        voice(
          sfx,
          t + k * 0.045,
          'square',
          note(72 + [0, 4, 7, 12, 16][k]),
          note(72 + [0, 4, 7, 12, 16][k]),
          0,
          0.06,
          0.002,
          0.03,
          0.16,
          3200,
        )
    },
    lost: t => voice(sfx, t, 'square', 330, 120, 0.22, 0.09, 0.002, 0.1, 0.18, 1200),
    pass: t => hiss(sfx, t, 'bandpass', 900, 2, 0.25, 0.24, 2600, 0.02),
    out: t => {
      for (const k of [0, 0.17])
        voice(sfx, t + k, 'square', 740, 560, 0.1, 0.12, 0.003, 0.08, 0.08, 2600)
      voice(sfx, t + 0.34, 'sine', 180, 42, 0.3, 0.5, 0.003, 0.1, 0.4)
    },
    warn: t => voice(sfx, t, 'square', 980, 980, 0, 0.05, 0.002, 0.04, 0.05, 3000),
    knock: t => {
      voice(sfx, t, 'sine', 210, 70, 0.1, 0.35, 0.002, 0.02, 0.16)
      hiss(sfx, t, 'highpass', 2400, 0.7, 0.13, 0.12)
    },
    level: t =>
      [0, 4, 7, 12, 7, 12, 16, 19].forEach((n, k) =>
        voice(
          sfx,
          t + k * 0.075,
          'square',
          note(69 + n),
          note(69 + n),
          0,
          0.075,
          0.003,
          0.06,
          0.25,
          3600,
        ),
      ),
    sticker: t =>
      [0, 7, 14].forEach((n, k) =>
        voice(sfx, t + k * 0.06, 'triangle', note(79 + n), note(79 + n), 0, 0.16, 0.002, 0.05, 0.3),
      ),
    thunder: t => {
      hiss(sfx, t + 0.35, 'lowpass', 460, 0.4, 0.75, 2.6, 60, 0.05)
      hiss(sfx, t + 0.5, 'lowpass', 160, 0.4, 0.9, 3.4, 40, 0.2)
    },
    duck: t =>
      [0, 0.16].forEach(k =>
        voice(sfx, t + k, 'sawtooth', 520, 330, 0.09, 0.22, 0.004, 0.05, 0.06, 900),
      ),
    ship: t =>
      [0, 5].forEach(n =>
        voice(sfx, t, 'sawtooth', note(41 + n), note(40.8 + n), 0.6, 0.26, 0.08, 0.6, 0.4, 480),
      ),
    tune: t =>
      [0, 4, 7, 4, 12].forEach((n, k) =>
        voice(
          sfx,
          t + k * 0.09,
          'square',
          note(72 + n),
          note(72 + n),
          0,
          0.1,
          0.003,
          0.05,
          0.07,
          2600,
        ),
      ),
    laser: t => voice(sfx, t, 'sawtooth', 2400, 130, 0.28, 0.16, 0.002, 0.14, 0.14, 3400),
  }
  return {
    cue(name, value) {
      if (context.state === 'running') cues[name]?.(context.currentTime + 0.005, value)
    },
    apply,
    stop() {
      out.disconnect()
    },
  }
}
