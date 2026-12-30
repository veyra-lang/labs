// The first five songs, moved here from radio.mjs as they were.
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

export function jukebox(context, destination, settings) {
  const music = context.createGain()
  music.gain.value = 0
  const tone = context.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 900
  const squeeze = context.createDynamicsCompressor()
  squeeze.threshold.value = -16
  squeeze.ratio.value = 3.5
  music.connect(tone).connect(squeeze).connect(destination)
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
  }
  return {
    /** 0 menu, 1 race, 2 close race, 3 last lap or turbo. */
    mood(next, region = 0) {
      if (SONGS[region] !== song) {
        song = SONGS[region] ?? SONGS[0]
        step = 0
      }
      level = next
      if (last !== level) {
        last = level
        apply()
      }
    },
    apply,
    stop() {
      clearInterval(timer)
      squeeze.disconnect()
    },
  }
}
