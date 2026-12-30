// Music and effects made in the browser. Five short songs, one per island,
// each in layers: the harder the race, the more of the song you hear.
const note = n => 440 * 2 ** ((n - 69) / 12)

// Bass and arpeggio are steps of a bar. '.' rests, digits pick a chord tone.
export const SONGS = [
  {
    name: 'Quay Lights',
    bpm: 122,
    root: 45,
    swing: 0.06,
    chords: [
      [0, 3, 7, 10],
      [-4, 0, 3, 7],
      [3, 7, 10, 14],
      [-2, 2, 5, 9],
    ],
    bass: '0..00.0.0..01.2.',
    arp: '0.2.1.3.2.1.3.2.',
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: '..x...x...x...xx',
    lead: [12, -1, 10, -1, 7, -1, -1, 10, 12, -1, 15, -1, 14, -1, 10, -1],
    wave: 'sawtooth',
  },
  {
    name: 'Dune Buggy',
    bpm: 104,
    root: 43,
    swing: 0.16,
    chords: [
      [0, 4, 7, 9],
      [5, 9, 12, 16],
      [2, 5, 9, 12],
      [7, 11, 14, 17],
    ],
    bass: '0.0..0.10..0.1.2',
    arp: '3..2..1.3..2..0.',
    kick: 'x..x..x...x.....',
    snare: '....x.......x..x',
    hat: 'x.x.x.x.x.x.x.x.',
    lead: [7, -1, -1, 9, 12, -1, 9, -1, 7, -1, 4, -1, -1, 2, 4, -1],
    wave: 'square',
  },
  {
    name: 'Moss Runner',
    bpm: 128,
    root: 38,
    swing: 0.03,
    chords: [
      [0, 3, 7, 14],
      [-2, 2, 5, 12],
      [-4, 0, 3, 10],
      [-5, -1, 2, 7],
    ],
    bass: '0.00.00.0.00.0.1',
    arp: '0123210301232103',
    kick: 'x..x....x.x.....',
    snare: '....x..x.x..x...',
    hat: 'x.xxx.xxx.xxx.xx',
    lead: [15, -1, -1, -1, 14, -1, 10, -1, 12, -1, -1, 7, -1, -1, 10, -1],
    wave: 'sawtooth',
  },
  {
    name: 'Blue Hour',
    bpm: 112,
    root: 40,
    swing: 0,
    chords: [
      [0, 7, 10, 15],
      [-4, 3, 8, 12],
      [3, 10, 15, 19],
      [-2, 5, 10, 14],
    ],
    bass: '0.....0.0...0.1.',
    arp: '3.1.2.0.3.2.1.0.',
    kick: 'x.......x.....x.',
    snare: '........x.......',
    hat: '..x...x...x.x.x.',
    lead: [19, -1, -1, 17, -1, -1, 15, -1, -1, 14, -1, -1, 10, -1, 12, -1],
    wave: 'triangle',
  },
  {
    name: 'Port Ember',
    bpm: 132,
    root: 41,
    swing: 0.02,
    chords: [
      [0, 3, 7, 12],
      [0, 3, 8, 12],
      [-2, 3, 7, 10],
      [-4, 1, 5, 8],
    ],
    bass: '0000.0000.000.01',
    arp: '0.3.0.2.0.3.1.2.',
    kick: 'x...x...x...x.x.',
    snare: '....x.......x...',
    hat: 'xxx.xxx.xxx.xxxx',
    lead: [12, 12, -1, 15, -1, 12, -1, 10, 12, -1, -1, 7, 8, -1, 7, -1],
    wave: 'sawtooth',
  },
]

export function radio(context, destination, settings) {
  const out = context.createGain()
  out.gain.value = 1
  out.connect(destination)
  const music = context.createGain()
  music.gain.value = 0
  const tone = context.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 900
  const squeeze = context.createDynamicsCompressor()
  squeeze.threshold.value = -16
  squeeze.ratio.value = 3.5
  music.connect(tone).connect(squeeze).connect(out)
  const sfx = context.createGain()
  sfx.gain.value = 0.5
  sfx.connect(out)
  const echo = context.createDelay(1)
  const back = context.createGain()
  back.gain.value = 0.32
  const damp = context.createBiquadFilter()
  damp.type = 'lowpass'
  damp.frequency.value = 2400
  echo.connect(damp).connect(back).connect(echo)
  back.connect(music)

  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
  const data = noise.getChannelData(0)
  let seed = 1
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    data[i] = seed / 2147483648
  }

  let song = SONGS[0]
  let step = 0
  let at = 0
  let timer
  let level = 0
  let last = -1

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

  function play(k, t, len) {
    const bar = Math.floor(k / 16)
    const q = k % 16
    const chord = song.chords[bar % 4]
    const tone2 = i => song.root + chord[i % 4]
    if (q === 0 && (bar % 2 === 0 || level < 2))
      for (const c of chord.slice(0, 3))
        for (const side of [-7, 6])
          voice(
            music,
            t,
            'sawtooth',
            note(song.root + 12 + c),
            note(song.root + 12 + c),
            0,
            0.022,
            0.2,
            len * 13,
            0.7,
            620 + level * 260,
            side,
          )
    const a = song.arp[q]
    if (a !== '.') {
      const f = note(tone2(+a) + 24)
      voice(music, t, 'triangle', f, f, 0, level ? 0.075 : 0.1, 0.004, 0.02, 0.2)
      if (q % 4 === 0) voice(echo, t, 'triangle', f, f, 0, 0.05, 0.004, 0.02, 0.2)
    }
    if (!level) return
    if (song.kick[q] === 'x') voice(music, t, 'sine', 150, 46, 0.1, 0.5, 0.002, 0.03, 0.18)
    if (song.snare[q] === 'x') {
      hiss(music, t, 'bandpass', 1900, 0.7, 0.24, 0.14)
      voice(music, t, 'triangle', 220, 150, 0.06, 0.13, 0.002, 0.01, 0.08)
    }
    if (song.hat[q] === 'x' && (level > 1 || q % 4 === 2))
      hiss(music, t, 'highpass', 8200, 0.8, q % 4 === 2 ? 0.085 : 0.045, 0.045)
    const b = song.bass[q]
    if (b !== '.') {
      const f = note(tone2(+b) - 12)
      voice(music, t, song.wave, f, f, 0, 0.17, 0.004, len * 0.55, 0.09, 260 + level * 170)
      voice(music, t, 'sine', f, f, 0, 0.14, 0.004, len * 0.6, 0.08)
    }
    if (level > 2) {
      const m = song.lead[(q + (bar % 2) * 3) % 16]
      if (m >= 0) {
        const f = note(song.root + 24 + m)
        for (const side of [-5, 5])
          voice(music, t, 'sawtooth', f, f, 0, 0.034, 0.01, len * 0.9, 0.16, 2600, side)
        voice(echo, t, 'sawtooth', f, f, 0, 0.02, 0.01, len, 0.12, 1800)
      }
    }
  }
  function tick() {
    if (context.state !== 'running') return
    const len = 15 / song.bpm
    if (at < context.currentTime - 0.3) at = context.currentTime + 0.05
    while (at < context.currentTime + 0.22) {
      play(step, at + (step % 2 ? len * song.swing : 0), len)
      at += len
      step++
    }
  }
  timer = setInterval(tick, 60)

  function apply() {
    const s = settings()
    const v = s.muted ? 0 : s.music * [0.42, 0.5, 0.56, 0.6][level]
    music.gain.setTargetAtTime(v, context.currentTime, 0.22)
    tone.frequency.setTargetAtTime([1500, 4200, 9000, 15000][level], context.currentTime, 0.3)
    echo.delayTime.value = (15 / song.bpm) * 3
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
    /** 0 menu, 1 race, 2 close race, 3 last lap or turbo. */
    mood(next, region = 0) {
      if (SONGS[region] !== song) {
        song = SONGS[region]
        step = 0
      }
      level = next
      if (last !== level) {
        last = level
        apply()
      }
    },
    apply,
    get song() {
      return song.name
    },
    stop() {
      clearInterval(timer)
      out.disconnect()
    },
  }
}
