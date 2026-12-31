// Plays notes: every note is a computed sound that starts at an exact time of the audio clock.
// Only nodes that every browser has. The audio thread does the work, the page only fills the queue.
import { section } from './score.mjs'

const db = x => 10 ** (x / 20)
const hz = m => 440 * 2 ** ((m - 69) / 12)
// Seconds that a sound may ring by itself. Longer notes end with it.
const LIFE = {
  twang: 2.8,
  mute: 0.4,
  chop: 0.55,
  upright: 1.7,
  pick: 1.7,
  organ: 2.4,
  combo: 2.4,
  banjo: 0.9,
  mandolin: 1.2,
  folk: 1.6,
  vibes: 2.6,
  celesta: 1.6,
  glock: 1.6,
  wood: 0.12,
  brush: 0.4,
  saz: 1.6,
  balalaika: 0.7,
  darbuka: 0.5,
  pipe: 1.1,
  zill: 0.8,
  tower: 2.6,
  jingle: 0.42,
  reed: 2.6,
  kick: 0.42,
  snare: 0.34,
  rim: 0.14,
  hat: 0.2,
  foot: 0.14,
  ride: 2.2,
  crash: 2.4,
  tom: 0.75,
  clap: 0.26,
  tamb: 0.3,
  shaker: 0.2,
  bell: 1.4,
}
// Played by a tone that never stops, so that notes can be tied: overtones, breath, height.
const WINDS = {
  // A trace of the second and third overtone, no more.
  whistle: {
    tones: [1, 0.045, 0.018],
    up: 12,
    level: 0.16,
    breath: 0.5,
    hiss: 0.022,
    tongue: -0.7,
  },
  // A closed tube of wood: the odd overtones, and more of them the harder it is blown.
  clarinet: {
    tones: [1, 0.05, 0.62, 0.05, 0.36, 0.07, 0.24, 0.1, 0.16, 0.08, 0.1, 0.06, 0.06, 0.03],
    up: 0,
    level: 0.15,
    breath: 0.12,
    hiss: 0.012,
    tongue: -0.25,
    open: [700, 3600],
  },
}
const steady = new Set(['organ', 'reed', 'fuzz', 'combo'])

/** Sounds of one player, the best for this key and force first. */
const best = (all, m, v) =>
  all.toSorted(
    (a, b) => Math.abs(a.m - m) - Math.abs(b.m - m) || Math.abs(a.v - v) - Math.abs(b.v - v),
  )

/**
 * The list of sounds that a song needs, each { who, voice, m, v, take, seconds, stage }.
 * Stage 0 is enough for the menu, 1 for the grid, 2 for the first minute of a race, 3 is the rest.
 * They come in this order.
 */
export function needs(song) {
  const used = {}
  const visit = (name, up) => {
    const versions = Math.max(
      1,
      ...Object.values(song.sections[name].parts).map(p => (Array.isArray(p) ? p.length : 1)),
    )
    for (let turn = 0; turn < versions; turn++) {
      const s = section(song, name, turn, up)
      const slowest = Math.min(...[song.sections[name].pace ?? 1].flat())
      const pace = 60 / (song.bpm * slowest * (song.sections[name].slow ?? 1))
      for (const n of s.bars.flat()) {
        const p = song.players[n.who]
        if (WINDS[p.voice]) continue
        const u = (used[n.who] ??= { notes: new Map() })
        const m = p.m ?? n.m ?? 60
        u.notes.set(m, Math.max(u.notes.get(m) ?? 0, n.len * pace))
      }
    }
  }
  const lift = song.lift ?? 2
  for (const [form, names] of Object.entries(song.forms))
    for (const name of new Set(names)) {
      if (form !== 'last') visit(name, 0)
      if (form !== 'calm' && form !== 'grid' && form !== 'road') visit(name, lift)
    }
  const list = []
  for (const [who, { notes }] of Object.entries(used)) {
    const p = song.players[who]
    const life = p.life ?? LIFE[p.voice] ?? 1.5
    const base = { who, voice: p.voice, ...p.sound }
    if (p.drum) {
      const takes = p.takes ?? (life > 1 ? 2 : 3)
      for (const v of life > 1 ? [0.75] : [0.5, 0.9])
        for (let take = 0; take < takes; take++)
          list.push({ ...base, m: p.m ?? 60, v, take, seconds: life })
      continue
    }
    // One sound for two or three keys. A repeated key takes turns between its neighbours.
    const all = [...notes.keys()].sort((a, b) => a - b)
    let last = -99
    for (const m of all) {
      if (m - last < (p.every ?? 2)) continue
      last = m
      const near = all.filter(k => Math.abs(k - m) <= 2).map(k => notes.get(k))
      const seconds = Math.min(life, Math.max(...near) * 1.1 + (steady.has(p.voice) ? 0.12 : 0.25))
      for (const v of p.touch ?? [0.75]) list.push({ ...base, m, v, take: 0, seconds })
    }
  }
  for (const sound of list) sound.stage = 3
  for (const [stage, names] of [
    [2, song.forms.road.slice(0, 4)],
    [1, song.forms.grid],
    [0, song.forms.calm],
  ])
    for (const name of new Set(names))
      for (let turn = 0; turn < 3; turn++)
        for (const n of section(song, name, turn).bars.flat()) {
          const own = list.filter(x => x.who === n.who)
          const drum = song.players[n.who].drum
          const some = drum ? own : best(own, n.m, n.v).slice(0, 1)
          for (const x of some) x.stage = Math.min(x.stage, stage)
        }
  return list.sort((a, b) => a.stage - b.stage)
}

/** The first part of an echo, going out softly. */
function fade(x, part) {
  const out = x.slice(0, Math.round(x.length * part))
  const n = Math.round(out.length * 0.3)
  for (let i = 0; i < n; i++) out[out.length - 1 - i] *= i / n
  return out
}

/** The same echo with fewer or more samples: `step` old ones for each new one. */
function refit(x, step) {
  const out = new Float32Array(Math.floor((x.length - 1) / step))
  for (let i = 0; i < out.length; i++) {
    const at = i * step
    const k = Math.floor(at)
    out[i] = (x[k] + (x[k + 1] - x[k]) * (at - k)) * step
  }
  return out
}

/**
 * The instruments of a song on an audio context.
 * sounds: what the studio made for needs(song), as { ...need, data }, room: two sides of the echo.
 * light: half the work for a small device, by a shorter echo from one side only.
 */
export function band(context, destination, song, sounds, room, light = false) {
  const rate = sounds.rate ?? context.sampleRate
  const now = () => context.currentTime
  const gain = (value, to) => {
    const g = context.createGain()
    g.gain.value = value
    if (to) g.connect(to)
    return g
  }
  // Everything meets here: the fog after a crash, a little tape, a gentle hand on the level.
  const out = gain(db(song.trim ?? 0), destination)
  const hand = context.createDynamicsCompressor()
  hand.threshold.value = -15
  hand.ratio.value = 2.2
  hand.knee.value = 12
  hand.attack.value = 0.012
  hand.release.value = 0.16
  hand.connect(out)
  const tape = context.createWaveShaper()
  tape.curve = Float32Array.from({ length: 2049 }, (_, i) => {
    const x = (i / 1024 - 1) * 2
    return Math.tanh(x * 0.95 + 0.02) / 0.95 - 0.021
  })
  tape.connect(hand)
  const head = gain(0.5, tape) // the curve covers -2..2
  const fog = context.createBiquadFilter()
  fog.type = 'lowpass'
  fog.frequency.value = 17000
  fog.Q.value = 0.5
  fog.connect(head)
  const sum = gain(1, song.plain ? out : fog)
  let echo = null
  if (room) {
    echo = context.createConvolver()
    echo.normalize = false
    // An echo has to come at the rate of the context, unlike every other sound.
    const own = context.sampleRate
    const sides = (light ? [fade(room[0], 0.6)] : room).map(x =>
      own === rate ? x : refit(x, rate / own),
    )
    const b = context.createBuffer(sides.length, sides[0].length, own)
    sides.forEach((x, k) => b.copyToChannel(x, k))
    echo.buffer = b
    if (!light || !context.createStereoPanner) echo.connect(sum)
    else {
      // The other ear hears the same echo with turned phases, which is wide enough.
      const turn = [430, 1900].map(f => {
        const a = context.createBiquadFilter()
        a.type = 'allpass'
        a.frequency.value = f
        a.Q.value = 0.5
        return a
      })
      const left = context.createStereoPanner()
      const right = context.createStereoPanner()
      left.pan.value = -1
      right.pan.value = 1
      echo.connect(left).connect(sum)
      echo.connect(turn[0]).connect(turn[1]).connect(right).connect(sum)
    }
  }

  const bank = new Map()
  /** More sounds, as they come out of the studio. */
  function add(more) {
    for (const s of more) {
      const b = context.createBuffer(1, s.data.length, rate)
      b.copyToChannel(s.data, 0)
      if (!bank.has(s.who)) bank.set(s.who, [])
      bank.get(s.who).push({ m: s.m, v: s.v, buffer: b })
    }
  }
  add(sounds)

  const players = {}
  let sway = null
  for (const [who, p] of Object.entries(song.players)) {
    const gate = gain(1)
    let last = gate
    for (const [type, f, q, g] of p.eq ?? []) {
      const e = context.createBiquadFilter()
      e.type = type
      e.frequency.value = f
      e.Q.value = q ?? 0.7
      e.gain.value = g ?? 0
      last.connect(e)
      last = e
    }
    if (p.pan && context.createStereoPanner) {
      const pan = context.createStereoPanner()
      pan.pan.value = p.pan
      last.connect(pan).connect(sum)
    } else last.connect(sum)
    if (echo && p.room) last.connect(gain(p.room, echo))
    players[who] = { ...p, gate, level: db(p.gain + 8), last: null, turn: 0 }
  }

  // ---- winds: one tone that glides, and the breath around it ----
  const air = context.createBuffer(1, rate, rate)
  const hiss = air.getChannelData(0)
  let s = 7
  for (let i = 0; i < hiss.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) | 0
    hiss[i] = s / 2147483648
  }
  function lips(p) {
    const tone = context.createOscillator()
    const kind = WINDS[p.voice]
    tone.setPeriodicWave(
      context.createPeriodicWave(
        new Float32Array(kind.tones.length + 1),
        new Float32Array([0, ...kind.tones]),
      ),
    )
    const wind = context.createBufferSource()
    wind.buffer = air
    wind.loop = true
    const mouth = context.createBiquadFilter()
    mouth.type = 'bandpass'
    mouth.Q.value = 7
    const breath = gain(kind.breath)
    const rough = context.createBiquadFilter()
    rough.type = 'highpass'
    rough.frequency.value = 3800
    const level = gain(0, p.gate)
    const shake = context.createOscillator()
    shake.frequency.value = 5.4
    const depth = gain(0, tone.detune)
    shake.connect(depth)
    let bore = null
    if (kind.open) {
      bore = context.createBiquadFilter()
      bore.type = 'lowpass'
      bore.Q.value = 0.6
      bore.frequency.value = kind.open[0]
      tone.connect(bore).connect(level)
    } else tone.connect(level)
    wind.connect(mouth).connect(breath).connect(level)
    wind.connect(rough).connect(gain(kind.hiss, level))
    tone.start()
    wind.start()
    shake.start()
    return {
      kind,
      tone,
      bore,
      mouth,
      level,
      depth,
      end: 0,
      stop: () => [tone, wind, shake].forEach(x => x.stop()),
    }
  }
  function blow(p, n, t, len) {
    const w = (p.lips ??= lips(p))
    const { kind } = w
    const f = hz(n.m + (p.up ?? kind.up))
    const legato = t - w.end < 0.03
    // The tongue starts a note a little low; a tied note only slides.
    const from = f * 2 ** ((n.from ? n.from : legato ? 0 : kind.tongue) / 12)
    if (!legato || n.from) w.tone.frequency.setValueAtTime(from, t)
    w.tone.frequency.setTargetAtTime(f, t, legato && !n.from ? 0.011 : 0.019)
    if (n.fall) w.tone.frequency.setTargetAtTime(f * 0.7, t + len * 0.6, len * 0.3)
    w.mouth.frequency.setTargetAtTime(f, t, 0.01)
    const v = p.level * n.v * kind.level // a bare tone is much louder than the sounds of the studio
    if (w.bore)
      w.bore.frequency.setTargetAtTime(kind.open[0] + kind.open[1] * n.v ** 1.6 + f, t, 0.03)
    if (legato) {
      w.level.gain.setTargetAtTime(v * 0.45, t - 0.004, 0.007)
      w.level.gain.setTargetAtTime(v, t + 0.018, 0.02)
    } else w.level.gain.setTargetAtTime(v, t, 0.016)
    w.level.gain.setTargetAtTime(v * 0.8, t + Math.min(0.12, len * 0.5), 0.15)
    w.depth.gain.setTargetAtTime(2, t, 0.02)
    if (n.sway || len > 0.5) w.depth.gain.setTargetAtTime(n.sway ? 26 : 15, t + 0.2, 0.12)
    w.end = t + len
    w.level.gain.setTargetAtTime(0, w.end - 0.012, 0.022)
  }

  // ---- everything else ----
  const queue = []
  let dice = 1
  const roll = () => ((dice = (Math.imul(dice, 48271) >>> 0) % 2147483647) / 2147483647) * 2 - 1
  /** note: { who, m, v, sway, from, fall }, t in seconds of the clock, len in seconds. */
  function play(note, t, len) {
    const p = players[note.who]
    t = Math.max(t, now() + 0.001)
    if (WINDS[p.voice]) return blow(p, note, t, len)
    const all = bank.get(note.who)
    if (!all) return
    const m = p.m ?? note.m ?? 60
    let pick
    if (p.drum) {
      const hard = all.filter(x => (all.some(y => y.v !== x.v) ? x.v > 0.6 === note.v > 0.6 : true))
      pick = hard[++p.turn % hard.length]
    } else {
      const order = best(all, m, note.v)
      pick = order[0]
      if (Math.abs(pick.m - m) > 5) return // its own sound is still in the studio
      if (p.last === pick.buffer && order[1] && Math.abs(order[1].m - m) <= 2.5) pick = order[1]
      p.last = pick.buffer
    }
    const source = context.createBufferSource()
    source.buffer = pick.buffer
    const base = 2 ** ((p.drum ? roll() * 0.12 : m - pick.m + roll() * 0.02) / 12)
    const speed = source.playbackRate
    speed.setValueAtTime(base, t)
    if (note.from) {
      speed.setValueAtTime(base * 2 ** (note.from / 12), t)
      speed.linearRampToValueAtTime(base, t + Math.min(0.09, len * 0.4))
    }
    if (note.fall) {
      speed.setValueAtTime(base, t + len * 0.55)
      speed.linearRampToValueAtTime(base * 0.79, t + len + 0.1)
    }
    if (note.sway) {
      if (!sway) {
        sway = context.createOscillator()
        sway.frequency.value = 5.1
        sway.start()
      }
      const depth = gain(0, speed)
      depth.gain.setTargetAtTime(base * 0.0085, t + 0.16, 0.12)
      sway.connect(depth)
      source.onended = () => sway.disconnect(depth)
    }
    const v = context.createGain()
    // Force in dB is not a straight line: soft strokes are much softer.
    const force = p.level * (p.drum ? note.v ** 1.5 : note.v ** 1.25)
    v.gain.setValueAtTime(force, t)
    source.connect(v).connect(p.gate)
    source.start(t)
    let end = t + pick.buffer.duration / base
    if (!p.drum || p.choke) {
      const stop = t + len
      const off = p.off ?? 0.035
      if (stop < end) {
        v.gain.setTargetAtTime(0, stop, off)
        end = Math.min(end, stop + off * 7)
        source.stop(end)
      }
    }
    queue.push({ t, end, source, v })
  }

  /** Nothing new after `t`. What rings may ring, unless `fade` seconds are given. */
  function hush(t, fade) {
    for (const n of queue) {
      if (n.t >= t - 0.001) {
        n.v.gain.cancelScheduledValues(0)
        n.v.gain.setValueAtTime(0, now())
        n.source.stop(t)
      } else if (fade && n.end > t) {
        n.v.gain.setTargetAtTime(0, t, fade / 3)
        n.source.stop(t + fade * 2)
      }
    }
    for (const p of Object.values(players))
      if (p.lips && p.lips.end > t) {
        for (const x of [p.lips.level.gain, p.lips.tone.frequency, p.lips.depth.gain])
          x.cancelScheduledValues(t)
        p.lips.level.gain.setTargetAtTime(0, t, 0.02)
        p.lips.end = t
      }
  }
  const parts = {}
  return {
    add,
    play,
    hush,
    out,
    /** Bring a part of the band to `level` (1 is as written) at time `t`. */
    part(name, level, t, slow = 0.02) {
      if (parts[name] === level) return
      parts[name] = level
      for (const p of Object.values(players))
        if (p.part === name) p.gate.gain.setTargetAtTime(level, t, slow)
    },
    /** Close or open the fog: the corner of the low-pass in Hz. */
    fog(f, t, slow = 0.08) {
      fog.frequency.setTargetAtTime(f, t, slow)
    },
    /** Forget notes that are over. */
    sweep() {
      const t = now()
      let k = 0
      for (const n of queue) if (n.end > t - 0.05) queue[k++] = n
      queue.length = k
    },
    get busy() {
      const t = now()
      return queue.filter(n => n.t <= t && n.end > t).length
    },
    stop(fade = 0.05) {
      const t = now()
      out.gain.setTargetAtTime(0, t, fade / 3)
      hush(t + fade * 2, 0.05)
      setTimeout(
        () => {
          out.disconnect()
          sway?.stop()
          for (const p of Object.values(players)) p.lips?.stop()
        },
        (fade * 3 + 0.3) * 1000,
      )
    },
  }
}
