// Rain on the road and on the lid, wind, blown sand, thunder. All of it is
// noise made in the browser, quiet under the engines and the music.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

/** Volumes of the voices for a moment of the weather: 0 is silence. */
export function loudness(now) {
  const open = now.inside ? 0.28 : 1
  return {
    rain: 0.27 * Math.sqrt(now.rain) * open,
    // A roof keeps the rain outside: a dull hush is left.
    bright: now.inside ? 620 : 2300 + 2400 * now.rain,
    lid: 0.13 * clamp(now.rain * 1.15) * (now.inside ? 0 : 1),
    wind: 0.38 * now.gale ** 1.4 * (now.inside ? 0.5 : 1),
    pitch: 170 + 330 * now.gale,
    howl: 0.075 * clamp((now.gale - 0.45) * 2) * (now.inside ? 1.5 : 1),
    grains: 0.17 * Math.max(now.dust, now.snowfall * now.gale) * open,
  }
}

/** One loop of noise. The end fades into the start, so it has no click. */
function loop(context, seconds, fill) {
  const rate = context.sampleRate
  const n = Math.floor(seconds * rate)
  const over = Math.floor(0.25 * rate)
  const raw = new Float32Array(n + over)
  let seed = 9176
  const roll = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return seed / 2147483648
  }
  fill(raw, rate, roll)
  const buffer = context.createBuffer(1, n, rate)
  const out = buffer.getChannelData(0)
  out.set(raw.subarray(0, n))
  for (let k = 0; k < over; k++) {
    const a = k / over
    out[k] = raw[k] * Math.sqrt(a) + raw[n + k] * Math.sqrt(1 - a)
  }
  return buffer
}
const hush = (data, rate, roll) => {
  for (let k = 0; k < data.length; k++) data[k] = roll()
}
/** Drops on a plastic lid: short dull taps, no two alike. */
const taps = (data, rate, roll) => {
  const many = Math.floor((data.length / rate) * 90)
  for (let q = 0; q < many; q++) {
    const at = Math.floor(((roll() + 1) / 2) * data.length)
    const loud = 0.1 + 0.55 * roll() ** 4
    const freq = 900 + 1500 * roll() ** 2 + 500 * roll()
    const len = Math.floor(rate * (0.006 + 0.012 * Math.abs(roll())))
    for (let k = 0; k < len * 4 && at + k < data.length; k++)
      data[at + k] +=
        loud *
        Math.exp(-k / len) *
        (0.62 * Math.sin((k / rate) * freq * 6.2832) + (k < len ? 0.4 * roll() : 0))
  }
}

export function voices(context, destination) {
  const out = context.createGain()
  out.gain.value = 0
  out.connect(destination)
  const parts = {}
  let noise = null
  let heard = 0
  let stopped = false

  function start() {
    if (noise) return
    noise = loop(context, 4.3, hush)
    const play = (buffer, rate, ...chain) => {
      const source = context.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.playbackRate.value = rate
      const gain = context.createGain()
      gain.gain.value = 0
      let node = source
      for (const [type, frequency, q] of chain) {
        const f = context.createBiquadFilter()
        f.type = type
        f.frequency.value = frequency
        f.Q.value = q
        node = node.connect(f)
        gain.filter ??= f
      }
      node.connect(gain).connect(out)
      source.start(0, Math.random() * 3)
      return { source, gain: gain.gain, filter: gain.filter }
    }
    parts.rain = play(noise, 1, ['lowpass', 7000, 0.3], ['highpass', 700, 0.3])
    parts.lid = play(loop(context, 3.7, taps), 1, ['highpass', 380, 0.4])
    parts.wind = play(noise, 0.61, ['bandpass', 240, 0.9], ['lowpass', 900, 0.4])
    parts.howl = play(noise, 0.83, ['bandpass', 760, 14])
    parts.grains = play(noise, 0.9, ['bandpass', 2600, 0.45])
  }

  /** A crack if it is near, then a long roll that comes in waves. */
  function thunder(near) {
    const t = context.currentTime + 0.02
    const source = context.createBufferSource()
    source.buffer = noise
    source.loop = true
    source.playbackRate.value = 0.5
    const low = context.createBiquadFilter()
    low.type = 'lowpass'
    low.Q.value = 0.6
    low.frequency.setValueAtTime(180 + 1500 * near * near, t)
    low.frequency.exponentialRampToValueAtTime(150 + 60 * near, t + 0.5 + 0.5 * near)
    low.frequency.exponentialRampToValueAtTime(90, t + 4.5)
    const gain = context.createGain()
    const top = 0.35 + 0.75 * near
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.linearRampToValueAtTime(top, t + (near > 0.6 ? 0.012 : 0.25))
    const steps = 9
    for (let k = 1; k <= steps; k++) {
      const fade = (1 - k / steps) ** 1.5
      gain.gain.linearRampToValueAtTime(
        Math.max(0.0001, top * fade * (0.35 + 0.65 * Math.random())),
        t + 0.2 + k * (0.42 + 0.16 * Math.random()),
      )
    }
    source.connect(low).connect(gain).connect(out)
    source.start(t, Math.random() * 3)
    source.stop(t + 6)
    source.onended = () => gain.disconnect()
  }

  return {
    /** Every frame of a race with weather. `volume` is 0 when the sound is off. */
    update(now, volume) {
      if (stopped || context.state !== 'running') return
      const t = context.currentTime
      out.gain.setTargetAtTime(volume, t, 0.12)
      if (now.thunder < heard) heard = now.thunder
      const some = now.rain + now.dust + now.snowfall + now.gale > 0.03
      if (!noise && !some) return
      start()
      const v = loudness(now)
      parts.rain.gain.setTargetAtTime(v.rain, t, 0.25)
      parts.rain.filter.frequency.setTargetAtTime(v.bright, t, 0.12)
      parts.lid.gain.setTargetAtTime(v.lid, t, 0.12)
      parts.wind.gain.setTargetAtTime(v.wind, t, 0.3)
      parts.wind.filter.frequency.setTargetAtTime(v.pitch, t, 0.4)
      parts.howl.gain.setTargetAtTime(v.howl, t, 0.4)
      parts.howl.filter.frequency.setTargetAtTime(v.pitch * 1.9, t, 0.6)
      parts.grains.gain.setTargetAtTime(v.grains, t, 0.3)
      if (now.thunder > heard) {
        heard = now.thunder
        if (volume > 0) thunder(now.thunderNear)
      }
    },
    /** Between races. */
    hush() {
      heard = 0
      out.gain.setTargetAtTime(0, context.currentTime, 0.2)
    },
    stop() {
      stopped = true
      for (const p of Object.values(parts)) p.source.stop()
      out.disconnect()
    },
  }
}
