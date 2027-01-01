// Rain on the road and on the lid, wind, blown sand, thunder. All of it is
// noise made in the browser, quiet under the engines and the music.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

/** Volumes of the voices for a moment of the weather: 0 is silence. */
export function loudness(now) {
  const roof = clamp(now.shelter ?? (now.inside ? 1 : 0))
  const open = 1 - 0.78 * roof
  return {
    rain: 0.21 * Math.sqrt(now.rain) * open,
    snow: 0.22 * now.snowfall * (0.47 + now.gale * 0.65) * open,
    // A roof keeps the rain outside: a dull hush is left.
    bright: 620 + (1680 + 2400 * now.rain) * (1 - roof),
    lid: 0.13 * clamp(now.rain * 1.15) * (1 - roof),
    wind: 0.38 * now.gale ** 1.4 * (1 - 0.67 * roof),
    pitch: 170 + 330 * now.gale,
    howl: 0.075 * clamp((now.gale - 0.45) * 2) * (1 - 0.52 * roof),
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
  const rolls = new Set()
  let sleeping = null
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
      const pan = context.createStereoPanner?.()
      node.connect(gain)
      if (pan) gain.connect(pan).connect(out)
      else gain.connect(out)
      source.start(0, Math.random() * 3)
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
        pan?.disconnect()
      }
      return { source, gain: gain.gain, filter: gain.filter, pan: pan?.pan }
    }
    parts.rain = play(noise, 1, ['lowpass', 7000, 0.3], ['highpass', 700, 0.3])
    // The far side of a squall arrives at the other ear with a darker
    // colour and a different noise phase. Powder has no hard lid clicks.
    parts.shower = play(noise, 0.82, ['bandpass', 1750, 0.47])
    parts.powder = play(noise, 0.49, ['bandpass', 880, 0.57], ['lowpass', 2700, 0.3])
    parts.lid = play(loop(context, 3.7, taps), 1, ['highpass', 380, 0.4])
    parts.wind = play(noise, 0.61, ['bandpass', 240, 0.9], ['lowpass', 900, 0.4])
    parts.howl = play(noise, 0.83, ['bandpass', 760, 14])
    parts.grains = play(noise, 0.9, ['bandpass', 2600, 0.45])
  }

  /** A crack if it is near, then a long roll that comes in waves. */
  function thunder(near, side, shelter) {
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
    const top = (0.35 + 0.75 * near) * (1 - 0.58 * shelter)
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
    const pan = context.createStereoPanner?.()
    source.connect(low).connect(gain)
    if (pan) {
      gain.connect(pan).connect(out)
      pan.pan.setValueAtTime(side * 0.84, t)
      pan.pan.linearRampToValueAtTime(-side * 0.41, t + 1.92)
      pan.pan.linearRampToValueAtTime(0, t + 4.5)
    } else gain.connect(out)
    source.start(t, Math.random() * 3)
    source.stop(t + 6)
    rolls.add(source)
    source.onended = () => {
      rolls.delete(source)
      source.disconnect()
      low.disconnect()
      gain.disconnect()
      pan?.disconnect()
    }
  }

  function release() {
    clearTimeout(sleeping)
    sleeping = null
    for (const key of Object.keys(parts)) {
      parts[key].source.stop()
      delete parts[key]
    }
    for (const source of rolls) source.stop()
    rolls.clear()
    noise = null
  }
  function rest() {
    if (noise && !sleeping) sleeping = setTimeout(release, 950)
  }
  return {
    /** Every frame of a race with weather. `volume` is 0 when the sound is off. */
    update(now, volume, camera) {
      if (stopped || context.state !== 'running') return
      const t = context.currentTime
      out.gain.setTargetAtTime(volume, t, 0.12)
      if (now.thunder < heard) heard = now.thunder
      const some = now.rain + now.dust + now.snowfall + now.gale > 0.03
      if (!volume || (!some && !rolls.size && now.thunder <= heard)) {
        heard = now.thunder
        out.gain.setTargetAtTime(0, t, 0.12)
        rest()
        return
      }
      clearTimeout(sleeping)
      sleeping = null
      start()
      const v = loudness(now)
      const x = camera?.[0] ?? 1,
        z = camera?.[2] ?? 0
      const vx = now.wind?.[0] ?? 0,
        vz = now.wind?.[1] ?? 0
      const side = clamp((vx * x + vz * z) / Math.max(1, Math.hypot(vx, vz)), -1, 1)
      parts.wind.pan?.setTargetAtTime(-side * 0.67, t, 0.23)
      parts.howl.pan?.setTargetAtTime(side * 0.72, t, 0.34)
      parts.rain.pan?.setTargetAtTime(-0.49 - side * 0.19, t, 0.33)
      parts.shower.pan?.setTargetAtTime(0.58 - side * 0.17, t, 0.33)
      parts.lid.pan?.setTargetAtTime(side * 0.23, t, 0.12)
      parts.grains.pan?.setTargetAtTime(-side * 0.8, t, 0.21)
      parts.powder.pan?.setTargetAtTime(side * 0.48, t, 0.24)
      parts.shower.gain.setTargetAtTime(v.rain * 0.87, t, 0.24)
      parts.shower.filter.frequency.setTargetAtTime(v.bright * 0.65, t, 0.18)
      parts.powder.gain.setTargetAtTime(v.snow, t, 0.27)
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
        const tx = now.thunderX ?? 0,
          tz = now.thunderZ ?? 0
        thunder(
          now.thunderNear,
          clamp((x * tx + z * tz) / Math.max(0.01, Math.hypot(tx, tz)), -1, 1),
          now.shelter ?? +!!now.inside,
        )
      }
    },
    /** Between races. */
    hush() {
      heard = 0
      out.gain.setTargetAtTime(0, context.currentTime, 0.12)
      rest()
    },
    stop() {
      stopped = true
      release()
      out.disconnect()
    },
  }
}
