// Decides what is played next. It knows the form of the song and the state of the race, but no
// sound: every bar comes out as plain notes, so tests can read a whole race without a browser.
import { section } from './score.mjs'

export function chance(seed) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** People play a little late, a little loud, and never twice the same. */
export function human(song, seed) {
  const rnd = chance(seed)
  const bell = () => (rnd() + rnd() + rnd() - 1.5) / 0.5 // about -3..3, most near 0
  const drift = {}
  return (note, grid = 0.25) => {
    const p = song.players[note.who]
    const d = (drift[note.who] ??= { t: 0, v: 0 })
    // Slow wandering plus a small error on each stroke.
    d.t = d.t * 0.86 + bell() * 0.5
    d.v = d.v * 0.8 + bell() * 0.6
    const loose = p.loose ?? 5
    const beat = note.at % 1
    const swing = song.swing ?? 0.5
    const small = song.swing16 ?? 0.5
    let at = note.at
    // The second eighth of a beat moves to `swing`, sixteenths fill the halves.
    if (Math.abs(beat - 0.5) < 0.01) at += swing - 0.5
    else if (Math.abs(beat - 0.25) < 0.01) at += swing * small - 0.25
    else if (Math.abs(beat - 0.75) < 0.01) at += swing + (1 - swing) * small - 0.75
    void grid
    const strong = Math.abs(beat) < 0.01 ? 0.03 : Math.abs(beat - 0.5) < 0.01 ? -0.02 : -0.05
    return {
      ...note,
      at,
      late: (note.late ?? 0) + (p.late ?? 0) + (d.t * 0.7 + bell() * 0.35) * loose * 0.45,
      v: Math.max(0.06, Math.min(1, note.v + (p.drum ? 0 : strong) + d.v * 0.02 + bell() * 0.018)),
    }
  }
}

/**
 * The form. Modes: 'calm' in the menus, 'grid' before the start, 'road' the race, 'last' the last
 * lap, 'win', 'podium' and 'lost' at the end, then silence.
 */
export function conductor(song, { seed = 1 } = {}) {
  const touch = human(song, seed)
  const turns = {}
  let mode = 'calm'
  let plan = [...song.forms.calm]
  let at = 0 // place in the plan
  let bar = 0 // bar of the section
  let up = 0
  let now = null
  let wanted = null
  let count = 0

  const open = () => {
    const name = plan[at]
    const turn = (turns[name] = (turns[name] ?? -1) + 1)
    now = section(song, name, turn, up)
    now.slow = song.sections[name].slow
    // One pace, or one for every bar: a dance that runs away.
    now.pace = [song.sections[name].pace ?? 1].flat()
    bar = 0
  }
  function enter(next) {
    mode = next
    up =
      next === 'last'
        ? (song.lift ?? 2)
        : next === 'win' || next === 'podium' || next === 'lost'
          ? up
          : 0
    plan = [...(song.forms[next] ?? [])]
    at = 0
    now = null
    wanted = null
  }
  const ending = m => m === 'win' || m === 'podium' || m === 'lost'
  return {
    get mode() {
      return mode
    },
    get up() {
      return up
    },
    /** The next bar goes there. The last lap waits for an even bar, so that no phrase breaks. */
    ask(next) {
      if (next !== mode) wanted = next
    },
    /** Go there now, in the middle of a bar: the start, the line, a new song. */
    cut(next) {
      enter(next)
    },
    /** How many bars lead to the green light. */
    lead: song.forms.grid.reduce((n, name) => n + section(song, name).bars.length, 0),
    /** One bar before the green light, counted from the end: -1 is the last one. */
    before(k) {
      const all = song.forms.grid.flatMap(name => section(song, name).bars)
      const notes = all[all.length + k]
      return notes
        ? { name: 'grid', notes: notes.map(n => touch(n)), beats: song.beats, pace: 1 }
        : null
    },
    /** The next bar, or null when the song is over. */
    next() {
      if (wanted && (wanted !== 'last' || !now || bar % 2 === 0)) enter(wanted)
      if (!now) {
        if (at >= plan.length) {
          if (ending(mode) || !plan.length) return null
          at = 0
        }
        open()
      }
      const total = now.bars.length
      const out = {
        name: now.name,
        bar,
        count: count++,
        notes: now.bars[bar].map(n => touch(n)),
        beats: song.beats,
        // Endings may slow down.
        pace:
          ([now.pace].flat()[bar] ?? [now.pace].flat().at(-1)) *
          (now.slow ? 1 + (now.slow - 1) * ((bar + 1) / total) ** 1.5 : 1),
        chords: now.chords.filter(
          c => c.at < (bar + 1) * song.beats - 1e-6 && c.at + c.len > bar * song.beats + 1e-6,
        ),
        up,
        mode,
      }
      if (++bar >= total) {
        now = null
        at++
      }
      return out
    },
  }
}
