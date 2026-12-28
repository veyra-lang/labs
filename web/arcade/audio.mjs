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
  function event(e, n, me) {
    if (!active || !context) return
    const who = e.from[n],
      kind = e.type[n],
      v = e.value[n]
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
