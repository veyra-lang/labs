// Short synthesized cues for the gallery games. There are no recordings and
// nothing is fetched. The first click or key opens the sound card. The choice
// to stay silent is kept for every game on the site.
const key = 'veyra.sound.1'
const pentatonic = [0, 2, 4, 7, 9]
export const pitch = (step, root = 60) => {
  const octave = Math.floor(step / 5)
  const note = root + 12 * octave + pentatonic[((step % 5) + 5) % 5]
  return 440 * 2 ** ((note - 69) / 12)
}

export function openTones(store = () => globalThis.localStorage) {
  let context = null,
    out = null,
    room = null,
    hiss = null,
    muted = false,
    busy = 0
  const beds = new Map()
  const listeners = new Set()
  try {
    muted = store().getItem(key) === 'off'
  } catch {}
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
  function open() {
    if (!Audio || muted) return
    try {
      if (!context) {
        context = new Audio({ latencyHint: 'interactive' })
        out = context.createGain()
        out.gain.value = 0.34
        const limit = context.createDynamicsCompressor()
        limit.threshold.value = -16
        limit.ratio.value = 5
        out.connect(limit).connect(context.destination)
        room = context.createConvolver()
        const tail = context.createBuffer(2, context.sampleRate * 1.3, context.sampleRate)
        let seed = 7
        for (let c = 0; c < 2; c++) {
          const data = tail.getChannelData(c)
          for (let i = 0; i < data.length; i++) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
            data[i] = (seed / 2147483648 - 1) * (1 - i / data.length) ** 3.2
          }
        }
        room.buffer = tail
        const wet = context.createGain()
        wet.gain.value = 0.16
        room.connect(wet).connect(out)
        hiss = context.createBuffer(1, context.sampleRate, context.sampleRate)
        const noise = hiss.getChannelData(0)
        for (let i = 0; i < noise.length; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
          noise[i] = seed / 2147483648 - 1
        }
      }
      context.resume().catch(() => {})
      for (const bed of beds.values()) bed.start?.()
    } catch {
      context = null
    }
  }
  const live = () => context && !muted && context.state === 'running' && busy < 26
  function shape(gain, at, dur, level, attack) {
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), at + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(attack + 0.01, dur))
  }
  function route(node, { pan = 0, wet = 0.5 }) {
    let end = node
    if (pan && context.createStereoPanner) {
      const side = context.createStereoPanner()
      side.pan.value = Math.max(-1, Math.min(1, pan))
      end.connect(side)
      end = side
    }
    end.connect(out)
    if (wet) {
      const send = context.createGain()
      send.gain.value = wet
      end.connect(send).connect(room)
    }
  }
  function track(source, at, dur) {
    busy++
    source.onended = () => {
      busy--
      source.disconnect()
    }
    source.start(at)
    source.stop(at + dur + 0.03)
  }
  function note(hz, o = {}) {
    if (!live()) return
    const { type = 'sine', dur = 0.24, gain = 0.3, attack = 0.005, after = 0, to = 0 } = o
    const at = context.currentTime + after,
      voice = context.createOscillator(),
      amp = context.createGain()
    voice.type = type
    voice.frequency.setValueAtTime(hz, at)
    if (to) voice.frequency.exponentialRampToValueAtTime(to, at + dur)
    shape(amp, at, dur, gain, attack)
    voice.connect(amp)
    route(amp, o)
    track(voice, at, dur)
  }
  function noise(o = {}) {
    if (!live()) return
    const { dur = 0.2, gain = 0.2, attack = 0.004, after = 0, from = 1800, to = from, q = 0.9 } = o
    const at = context.currentTime + after,
      source = context.createBufferSource(),
      band = context.createBiquadFilter(),
      amp = context.createGain()
    source.buffer = hiss
    source.loop = true
    band.type = o.type ?? 'bandpass'
    band.Q.value = q
    band.frequency.setValueAtTime(from, at)
    band.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + dur)
    shape(amp, at, dur, gain, attack)
    source.connect(band).connect(amp)
    route(amp, o)
    track(source, at, dur)
  }
  // A held sound with one level: rain, rails, a crowd. It starts silent.
  function bed(id, o = {}) {
    if (beds.has(id)) return beds.get(id)
    let amp = null,
      source = null,
      filter = null,
      wanted = 0,
      hz = o.hz ?? 500
    const bed = {
      start() {
        if (source || !context) return
        filter = context.createBiquadFilter()
        filter.type = o.type ?? 'lowpass'
        filter.Q.value = o.q ?? 0.6
        filter.frequency.value = hz
        amp = context.createGain()
        amp.gain.value = 0
        if (o.wave) {
          source = context.createOscillator()
          source.type = o.wave
          source.frequency.value = o.pitch ?? 60
        } else {
          source = context.createBufferSource()
          source.buffer = hiss
          source.loop = true
          source.playbackRate.value = o.rate ?? 0.5
        }
        source.connect(filter).connect(amp).connect(out)
        source.start()
        bed.set(wanted, hz)
      },
      // step bends an oscillator to a new pitch.
      set(level, tone = hz, step = 0) {
        wanted = level
        hz = tone
        if (!amp) return
        const t = context.currentTime
        amp.gain.setTargetAtTime(muted ? 0 : level, t, 0.12)
        filter.frequency.setTargetAtTime(tone, t, 0.12)
        if (step && o.wave) source.frequency.setTargetAtTime(step, t, 0.03)
      },
    }
    beds.set(id, bed)
    if (context) bed.start()
    return bed
  }
  const cues = {
    tap: () => note(520, { type: 'triangle', dur: 0.07, gain: 0.16, to: 380, wet: 0.2 }),
    turn: () => {
      note(260, { type: 'triangle', dur: 0.09, gain: 0.2, to: 420, wet: 0.3 })
      noise({ dur: 0.05, gain: 0.07, from: 3200, wet: 0.2 })
    },
    no: () => note(190, { type: 'square', dur: 0.14, gain: 0.09, to: 120, wet: 0 }),
    coin: () => {
      note(988, { type: 'triangle', dur: 0.09, gain: 0.17 })
      note(1319, { type: 'triangle', dur: 0.26, gain: 0.17, after: 0.07 })
    },
    pop: () => note(330, { dur: 0.12, gain: 0.24, to: 780, wet: 0.2 }),
    thud: () => {
      note(120, { dur: 0.24, gain: 0.4, to: 42, wet: 0.2 })
      noise({ dur: 0.12, gain: 0.12, from: 420, to: 160, wet: 0.2 })
    },
    whoosh: () => noise({ dur: 0.34, gain: 0.16, attack: 0.09, from: 420, to: 2400, q: 0.7 }),
    hurt: () => {
      note(220, { type: 'sawtooth', dur: 0.26, gain: 0.14, to: 74, wet: 0.2 })
      noise({ dur: 0.16, gain: 0.12, from: 900, to: 220 })
    },
    win: () =>
      [0, 2, 4, 5, 7].forEach((s, i) =>
        note(pitch(s, 64), { type: 'triangle', dur: 0.55, gain: 0.2, after: i * 0.085, wet: 0.9 }),
      ),
    lose: () =>
      [4, 2, 0].forEach((s, i) =>
        note(pitch(s, 50), { type: 'triangle', dur: 0.5, gain: 0.2, after: i * 0.16, wet: 0.8 }),
      ),
    level: () =>
      [0, 4, 5, 9].forEach((s, i) => {
        note(pitch(s, 60), { type: 'triangle', dur: 0.8, gain: 0.17, after: i * 0.11, wet: 1 })
        note(pitch(s, 72), { dur: 0.8, gain: 0.08, after: i * 0.11, wet: 1 })
      }),
  }
  const api = {
    get muted() {
      return muted
    },
    get ready() {
      return !!live()
    },
    unlock: open,
    note,
    noise,
    bed,
    play: name => cues[name]?.(),
    // A rising scale for a chain of good moves. It stops climbing at the top.
    chain: (n, o = {}) =>
      note(pitch(Math.min(14, n), o.root ?? 60), {
        type: 'triangle',
        dur: 0.34,
        gain: 0.2,
        wet: 0.8,
        ...o,
      }),
    mute(on) {
      muted = on
      try {
        store().setItem(key, on ? 'off' : 'on')
      } catch {}
      if (on) context?.suspend().catch(() => {})
      else open()
      for (const f of listeners) f(muted)
    },
    watch(f) {
      listeners.add(f)
    },
    rest(on) {
      if (!context || muted) return
      if (on) context.suspend().catch(() => {})
      else context.resume().catch(() => {})
    },
  }
  return api
}
export const tones = openTones()

// Browsers start audio only inside a real gesture.
export function wakeTones(page = globalThis) {
  for (const type of ['pointerdown', 'keydown'])
    page.addEventListener(type, () => tones.unlock(), { capture: true, passive: true })
  page.document.addEventListener('visibilitychange', () => tones.rest(page.document.hidden))
}
