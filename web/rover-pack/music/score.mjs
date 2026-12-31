// How a song is written down, and how it becomes notes.
//
// A line:   'd5:2 b4 >g4:3 _:2 | …'   note, octave, ':' and its length in units of the grid.
//   _ rest   - the note before goes on   a4+e5 together   > strong   ( soft   ' short
//   / slides up into the note   \ slides down into it   ~ sways   % falls away at its end
//   * the pick runs up and down on it, four strokes a beat
// A beat:   '9...6...'   sixteen signs a bar (or the grid of the song), the digit is the force.
// Chords:   'G | B7 | Em G7/F'   the chords of one bar share it equally.
const STEPS = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
const sign = s => (s === '#' ? 1 : s === 'b' ? -1 : 0)
/** 'f#4' as a number, c4 is 60. */
export function pitch(text) {
  const [, name, mark, octave] = /^([a-g])([#b]?)(-?\d)$/.exec(text)
  return STEPS[name] + sign(mark) + 12 * (+octave + 1)
}
const QUALITY = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  5: [0, 7],
  6: [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  7: [0, 4, 10, 7],
  m7: [0, 3, 10, 7],
  maj7: [0, 4, 11, 7],
  9: [0, 4, 10, 14],
  m9: [0, 3, 10, 14],
  maj9: [0, 4, 11, 14],
  69: [0, 4, 9, 14],
  '7b9': [0, 4, 10, 13],
  m7b5: [0, 3, 6, 10],
  dim: [0, 3, 6, 9],
  sus4: [0, 5, 7],
  '7sus4': [0, 5, 10, 7],
  add9: [0, 4, 7, 14],
}
export function chord(text) {
  const [, name, mark, kind, bassName, bassMark] =
    /^([A-G])([#b]?)([^/]*)(?:\/([A-G])([#b]?))?$/.exec(text)
  if (!QUALITY[kind]) throw Error(`Unknown chord ${text}`)
  const root = (STEPS[name.toLowerCase()] + sign(mark) + 12) % 12
  const bass = bassName ? (STEPS[bassName.toLowerCase()] + sign(bassMark) + 12) % 12 : root
  return { name: text, root, bass, tones: QUALITY[kind].map(t => (root + t) % 12) }
}
export function chords(text, beats) {
  return text.split('|').flatMap((bar, b) => {
    const list = bar.trim().split(/\s+/)
    const len = beats / list.length
    return list.map((c, i) => ({ ...chord(c), at: b * beats + i * len, len }))
  })
}

const TOKEN = /^([>(/\\~%*]*)(_|-|[a-g][#b]?\d(?:\+[a-g][#b]?\d)*)('?)(?::([\d.]+))?$/
/** Text to notes: { at, len } in beats from the start of the text. */
export function line(text, beats, grid = 2) {
  const out = []
  let last = null
  text.split('|').forEach((bar, b) => {
    let at = 0
    for (const word of bar.trim().split(/\s+/)) {
      const m = TOKEN.exec(word)
      if (!m) throw Error(`Cannot read "${word}" in bar ${b + 1}: ${bar.trim()}`)
      const [, marks, what, short, size] = m
      const len = +(size ?? 1) / grid
      const start = b * beats + at
      at += len
      if (what === '_') last = null
      else if (what === '-') {
        if (last) for (const n of last) n.len += len
      } else {
        const now = what.split('+').map(p => ({
          at: start,
          len: short ? len * 0.45 : len,
          m: pitch(p),
          v: marks.includes('>') ? 0.92 : marks.includes('(') ? 0.42 : 0.7,
          ...(marks.includes('/') && { from: -2 }),
          ...(marks.includes('\\') && { from: 1 }),
          ...(marks.includes('~') && { sway: 1 }),
          ...(marks.includes('%') && { fall: 1 }),
        }))
        if (marks.includes('*')) {
          for (const n of now)
            for (let k = 0; k < n.len * 4 - 0.01; k++)
              out.push({
                ...n,
                at: n.at + k / 4,
                len: 0.25,
                v: n.v * (k ? (k % 2 ? 0.74 : 0.86) : 1.08),
              })
          last = null
          continue
        }
        last = now
        out.push(...last)
      }
    }
    if (Math.abs(at - beats) > 1e-6)
      throw Error(`Bar ${b + 1} has ${at} beats, not ${beats}: ${bar.trim()}`)
  })
  return out
}

/** The nearest way to play a chord from where the hand is. */
export function grip(c, { low, high, count = 3, skipRoot = false }, hand) {
  let tones = c.tones.slice(skipRoot && c.tones.length > count ? 1 : 0)
  if (tones.length > count) tones = tones.slice(0, count)
  const pcs = [...new Set(tones)].sort((a, b) => a - b)
  let best = null
  for (let start = low; start < low + 12; start++) {
    if (!pcs.includes(start % 12)) continue
    const notes = [start]
    let k = pcs.indexOf(start % 12)
    while (notes.length < count) {
      k = (k + 1) % pcs.length
      const top = notes[notes.length - 1]
      notes.push(top + (((pcs[k] - top) % 12) + 12 || 12))
      while (notes[notes.length - 1] - top > 12) notes[notes.length - 1] -= 12
    }
    let cost = Math.max(0, notes[notes.length - 1] - high) * 5
    if (hand?.length === notes.length)
      notes.forEach((n, i) => (cost += Math.abs(n - hand[i]) + (n === hand[i] ? -0.5 : 0)))
    else cost += Math.abs(notes[0] - (low + 4))
    if (!best || cost < best.cost) best = { cost, notes }
  }
  return best.notes
}

/** A rhythm of digits becomes strokes: { at, len, v } with len up to the next stroke. */
export function strokes(text, beats) {
  const bars = text.split('|').map(b => b.replace(/\s/g, ''))
  const out = []
  bars.forEach((bar, b) => {
    const step = beats / bar.length
    for (let i = 0; i < bar.length; i++)
      if (bar[i] !== '.' && bar[i] !== '-') {
        let len = 1
        while (bar[i + len] === '-') len++
        out.push({ at: b * beats + i * step, len: len * step, v: +bar[i] / 9 })
      }
  })
  return out
}

// Two bars swap places when a section returns; longer patterns belong to their bars.
const pick = (bar, turn, size) => (size > 2 ? bar : bar + turn) % size

/** One section of a song as bars of notes. `turn` counts how often the section came before. */
export function section(song, name, turn = 0, up = 0) {
  const s = song.sections[name]
  if (!s) throw Error(`No section ${name}`)
  const beats = song.beats
  const list = chords(s.chords, beats)
  const count = Math.round(list.at(-1).at + list.at(-1).len) / beats
  const size = s.bars ?? count
  const notes = []
  const push = (who, n) => n.at < size * beats - 1e-6 && notes.push({ who, ...n })
  // The hand has to leave the old chord before it can hold the new one.
  const until = (at, len) => {
    const t = at % (count * beats)
    const c = list.findLast(c => c.at <= t + 1e-6)
    return Math.min(len, c.at + c.len - t)
  }
  for (const [who, versions] of Object.entries(s.parts)) {
    const part = Array.isArray(versions) ? versions[turn % versions.length] : versions
    if (!part) continue
    if (who === 'drums') {
      const names = part.trim().split(/\s+/)
      for (let b = 0; b < size; b++) {
        const beat = song.drums[names[b % names.length]]
        if (!beat) throw Error(`No beat ${names[b % names.length]}`)
        for (const [piece, text] of Object.entries(beat)) {
          // A piece with several bars takes turns.
          const own = text.split('|')
          for (const k of strokes(own[pick(b, turn, own.length)], beats))
            push(piece, { ...k, at: k.at + b * beats, drum: true })
        }
      }
    } else if (typeof part === 'string' || part.line) {
      const text = part.line ?? part
      for (const n of line(text, beats, part.grid ?? song.players[who].grid ?? 2)) push(who, n)
    } else if (part.roll) {
      // Single notes of the grip, one after the other. 'd' is the short string that never changes.
      const own = part.roll.split('|').map(x => x.trim())
      let hand = null
      for (let b = 0; b < size; b++) {
        const text = own[pick(b, turn, own.length)]
        const step = beats / text.length
        for (let i = 0; i < text.length; i++) {
          if (text[i] === '.') continue
          const at = b * beats + i * step
          const now = list.findLast(c => c.at <= (at % (count * beats)) + 1e-6)
          if (hand?.of !== now) hand = Object.assign(grip(now, part, hand), { of: now })
          // Three, three, two: the thumb leans on the notes that make it roll.
          const lean = [0, 3, 6].includes(i % 8) ? 0.82 : 0.56
          push(who, {
            at,
            len: until(at, part.len ?? step * 1.8),
            m: text[i] === 'd' ? part.drone : hand[+text[i]],
            v: lean * (part.v ?? 1),
            ...(text[i] === 'd' && { still: 1 }),
          })
        }
      }
    } else {
      // Chords in a rhythm.
      const own = part.comp.split('|')
      let hand = null
      for (let b = 0; b < size; b++)
        for (const k of strokes(own[pick(b, turn, own.length)], beats)) {
          const at = b * beats + k.at
          const now = list.findLast(c => c.at <= (at % (count * beats)) + 1e-6)
          if (hand?.of !== now) hand = Object.assign(grip(now, part, hand), { of: now })
          const down = Math.round(k.at * 4) % 4 === 0
          hand.forEach((m, i) =>
            push(who, {
              at,
              len: until(at, part.hold ? k.len * part.hold : (part.len ?? k.len)),
              m,
              v: k.v * (part.top && i === hand.length - 1 ? part.top : 1),
              // The pick crosses the strings: down from the low one, up from the high one.
              late: (part.strum ?? 0) * (down ? i : hand.length - 1 - i),
            }),
          )
        }
    }
  }
  for (const n of notes) {
    if (n.drum || n.m === undefined) continue
    const p = song.players[n.who]
    // Steps between the keys of a piano, for those who can play them.
    if (p.frets) n.m += song.frets[((n.m % 12) + 12) % 12] ?? 0
    if (!p.fixed) n.m += up
  }
  notes.sort((a, b) => a.at - b.at)
  return {
    name,
    bars: Array.from({ length: size }, (_, b) =>
      notes
        .filter(n => n.at >= b * beats - 1e-6 && n.at < (b + 1) * beats - 1e-6)
        .map(n => ({ ...n, at: n.at - b * beats })),
    ),
    chords: list.map(c => ({
      ...c,
      root: (c.root + up) % 12,
      tones: c.tones.map(t => (t + up) % 12),
    })),
  }
}
