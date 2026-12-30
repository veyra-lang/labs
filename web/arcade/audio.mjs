// Original one-shot arcade effects. No music, recordings or network fetches.
export function effects() {
  let context,
    output,
    active = true
  const enable = on => {
    active = on
    if (!on) {
      if (output) output.gain.value = 0
      return
    }
    if (!window.AudioContext) return
    try {
      if (!context) {
        context = new AudioContext()
        output = context.createGain()
        output.connect(context.destination)
      }
      output.gain.value = 0.18
      context.resume().catch(() => {})
    } catch {}
  }
  function ping(hz, tail, time, level = 0.27, wave = 'square', delay = 0) {
    if (!context || !active || context.state !== 'running') return
    const t = context.currentTime + delay,
      voice = context.createOscillator(),
      gain = context.createGain()
    voice.type = wave
    voice.frequency.setValueAtTime(hz, t)
    voice.frequency.exponentialRampToValueAtTime(tail, t + time)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(level, t + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + time)
    voice.connect(gain)
    gain.connect(output)
    voice.start(t)
    voice.stop(t + time + 0.004)
  }
  // After dark. A chain climbs a scale, so a long one is heard as well.
  const scale = [392, 440, 523, 587, 659, 784, 880, 1047]
  function street(kind, to, chain) {
    if (kind === 20) {
      const hz = scale[Math.min(scale.length - 1, Math.max(0, chain - 1))]
      ping(hz, hz * 1.5, 0.12, 0.24, 'triangle')
      if (to > 2)
        for (const k of [1, 2, 3])
          ping(hz * (1 + k / 4), hz * (1 + k / 4), 0.22, 0.2, 'triangle', k * 0.08)
    } else if (kind === 21) {
      ping(330, 330, 0.3, 0.2, 'sine')
      ping(495, 495, 0.42, 0.2, 'sine', 0.09)
    } else if (kind === 22) ping(300, 95, 0.4, 0.26, 'sine')
    else if (kind === 23) ping(96, 28, 0.5, 0.9, 'sine')
    else if (kind === 24)
      [392, 523, 659].forEach((hz, k) => ping(hz, hz, 0.3, 0.2, 'triangle', k * 0.1))
    else if (kind === 25) ping(240, 480, 0.09, 0.12, 'sine')
    else if (kind === 26) ping(1500, 1180, 0.05, 0.12, 'triangle')
    else if (kind === 27) ping(180, 900, 0.5, 0.35, 'triangle')
    else if (kind === 28) ping(130, 60, 0.12, 0.3, 'square')
  }
  function event(e, n, me, chain = 0) {
    if (!active || !context) return
    const who = e.from[n],
      kind = e.type[n],
      v = e.value[n]
    if (kind >= 20) {
      street(kind, e.to[n], chain)
      return
    }
    if (who !== me && e.to[n] !== me) return
    if (kind === 1 || kind === 5) {
      if (who === me) {
        ping([530, 177, 1500, 300, 740, 490, 320][v], 63, 0.11, 0.31, 'sawtooth')
        ping(160, 34, 0.13, 0.6, 'sine')
      }
    } else if (kind === 2) {
      if (who === me) ping(220, 57, 0.2, 0.39, 'triangle')
      else ping(1220, 690, 0.085, 0.22)
    } else if (kind === 3) {
      ping(who === me ? 440 : 370, who === me ? 60 : 1350, 0.23, 0.46, 'triangle')
    } else if (kind === 4) ping(162, 30, 0.35, 0.64, 'sawtooth')
    else if (kind === 6) ping(v === 2 ? 180 : 370, 720, 0.15, 0.13, 'sine')
    else if (kind === 7) ping(470, 270, 0.11, 0.18)
    else if (kind >= 8) ping(544, 1320, 0.23, 0.32, 'triangle')
  }
  return { enable, event, tap: () => ping(442, 726, 0.085, 0.22) }
}
