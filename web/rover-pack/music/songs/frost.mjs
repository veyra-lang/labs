// Frost Fair, the circuit of New Year. The clock strikes twelve on the grid and the last stroke is
// the start. Then three horses: balalaikas, an accordion, sleigh bells and hooves in a gallop
// (long, short, short), and in the middle a dance that begins slowly and runs away.
const LOW = 'a4:4 d5:4 f#5:6 e5:2'
export const frost = {
  id: 'frost',
  name: 'Three Horses to Midnight',
  bpm: 146,
  trim: 0.5,
  beats: 4,
  lift: 2,
  rush: 1.07,
  land: ['kick', 'jingle'],
  room: { kind: 'square', seconds: 1.3, size: 2.4, bright: 6800 },
  // mix: bal=-7 second=-11 chop=-14 acc=-9.5 squeeze=-14.5 cel=-12 bass=-8 kick=-11.5 snare=-14.5 jingle=-18.5 hoof=-19 clip=-21 tamb=-22 clap=-18 crash=-20 tower=-15 tomA=-19 tomC=-18
  players: {
    bal: {
      voice: 'balalaika',
      touch: [0.5, 0.85],
      grid: 4,
      gain: -8.5,
      pan: 0.12,
      room: 0.18,
      part: 'lead',
      loose: 5,
    },
    second: {
      voice: 'balalaika',
      grid: 4,
      gain: -11.5,
      pan: -0.25,
      room: 0.18,
      part: 'lead',
      late: 3,
      loose: 6,
    },
    chop: {
      voice: 'balalaika',
      gain: -16,
      pan: 0.45,
      room: 0.12,
      part: 'comp',
      every: 3,
      life: 0.3,
      loose: 4,
    },
    acc: {
      voice: 'reed',
      grid: 4,
      gain: -14.5,
      pan: -0.2,
      room: 0.2,
      part: 'lead',
      late: 5,
      loose: 6,
    },
    squeeze: {
      voice: 'reed',
      gain: -17,
      pan: -0.42,
      room: 0.18,
      part: 'comp',
      every: 3,
      late: 3,
      loose: 5,
    },
    cel: {
      voice: 'celesta',
      grid: 4,
      gain: -15,
      pan: 0.4,
      room: 0.35,
      part: 'spark',
      every: 3,
      loose: 4,
    },
    bass: { voice: 'upright', grid: 4, gain: -9, room: 0.05, part: 'bass', late: 1, loose: 4 },
    kick: {
      voice: 'kick',
      drum: 1,
      gain: -11.5,
      room: 0.07,
      part: 'beat',
      loose: 3,
      sound: { f: 60, ring: 0.24, click: 1700 },
    },
    snare: {
      voice: 'snare',
      drum: 1,
      gain: -11.5,
      pan: 0.05,
      room: 0.16,
      part: 'beat',
      late: 1,
      loose: 4,
      sound: { f: 225 },
    },
    jingle: { voice: 'jingle', drum: 1, gain: -13.5, pan: -0.3, room: 0.16, part: 'top', loose: 7 },
    hoof: { voice: 'wood', m: 72, drum: 1, gain: -13, pan: 0.3, room: 0.14, part: 'top', loose: 5 },
    clip: {
      voice: 'wood',
      m: 78,
      drum: 1,
      gain: -13,
      pan: 0.42,
      room: 0.14,
      part: 'top',
      loose: 5,
    },
    tamb: { voice: 'tamb', drum: 1, gain: -14.5, pan: -0.45, room: 0.08, part: 'top', loose: 6 },
    clap: { voice: 'clap', drum: 1, gain: -11, pan: 0.1, room: 0.28, part: 'spark', loose: 9 },
    crash: { voice: 'crash', drum: 1, gain: -13.5, pan: 0.3, room: 0.12, part: 'beat', loose: 3 },
    tower: {
      voice: 'tower',
      m: 59,
      drum: 1,
      gain: -21,
      pan: -0.05,
      room: 0.6,
      takes: 1,
      part: 'beat',
      loose: 3,
    },
    tomA: {
      voice: 'tom',
      m: 52,
      drum: 1,
      gain: -20,
      pan: 0.25,
      room: 0.14,
      part: 'beat',
      loose: 5,
    },
    tomC: {
      voice: 'tom',
      m: 42,
      drum: 1,
      gain: -19.5,
      pan: -0.25,
      room: 0.14,
      part: 'beat',
      loose: 4,
    },
  },
  drums: {
    strike: { tower: '8...7...8...7...' },
    strikeB: { tower: '8...7...8...7...', jingle: '3...4...4...5...' },
    strikeC: { tower: '8...8...8...9...', jingle: '5.4.5.4.6.5.7.6.', snare: '........4.445566' },
    gallop: {
      hoof: '7...6...7...6...',
      clip: '..54..44..54..44',
      jingle: '7...5...7...5...',
      kick: '8.......7.......',
      snare: '....6.......6...',
    },
    trot: { hoof: '7...6...7...6...', clip: '..54..44..54..44', jingle: '7...5...7...5...' },
    polka: {
      kick: '8...7...8...7...|8...7...8...7..5',
      snare: '..7...7...7...7.|..7...7...7...74',
      jingle: '7...5...7...5...',
      hoof: '6...5...6...5...',
      clip: '..44..33..44..34',
    },
    fair: {
      crash: '6...............|................|................|................',
      kick: '8...7...8...7...',
      snare: '..7..38...7..38.|..7..38...7..388',
      jingle: '7.4.6.4.7.4.6.4.',
      tamb: '..6...6...6...6.',
      clap: '....6.......6...',
    },
    fillA: { kick: '8...8...8.......', snare: '..7...7.6.668.88', jingle: '7...5...7.......' },
    fillB: {
      kick: '8...8...8...8...',
      snare: '8.888.88........',
      tomA: '........8.88....',
      tomC: '............8.88',
      jingle: '7...7...7...7...',
    },
    knees: { kick: '7.......7.......', clap: '....5.......5...', tamb: '....4.......4...' },
    kneesB: {
      kick: '7...6...7...6...',
      clap: '....6.......6...',
      tamb: '..5...5...5...5.',
      snare: '..4...4...4...4.',
    },
    kneesC: {
      kick: '8...7...8...7...',
      clap: '....7.......7...',
      tamb: '..6...6...6...6.',
      snare: '..6..36...6..366',
      jingle: '6...6...6...6...',
    },
    globe: { jingle: '4.......3.......' },
    globeB: { jingle: '4.......3.......', tower: '4...............' },
    push: { kick: '8...8...8...8...', snare: '4455556666777889', jingle: '6.6.6.6.6.6.6.6.' },
    race: {
      crash: '6...............|................',
      kick: '8...8...8...8...|8...8...8...8..6',
      snare: '3.8..38.3.8..38.|3.8..38.3.8.3888',
      jingle: '8.5.7.5.8.5.7.5.',
      tamb: '..7...7...7...7.',
      hoof: '7...6...7...6...',
      clip: '..55..44..55..44',
      clap: '....7.......7...',
    },
    peal: {
      tower: '8...7...8...7...',
      crash: '8.......7.......',
      kick: '9...8...9...8...',
      snare: '8.888.888.888.88',
      jingle: '8.7.8.7.8.7.8.7.',
    },
    shots: {
      tower: '9...............',
      kick: '9.....9.....9...',
      snare: '8.....8.....8...',
      crash: '7...........7...',
      jingle: '8.....8.....8...',
    },
    hit: {
      tower: '9...............',
      kick: '9...............',
      crash: '7...............',
      jingle: '8.7.6.5.4.4.3.3.',
    },
    toll: { tower: '6...............' },
    none: { kick: '................' },
    snow: { jingle: '3.......2.......' },
  },
  sections: {
    grid: {
      chords: 'Bm | Bm | F#7',
      parts: {
        cel: '(f#5:2 (b5 (b5 (d6:4 _:8 | (f#5:2 (b5 (b5 (d6:2 (c#6:2 (b5:4 _:4 | c#6:2 a#5 c#6 e6:2 c#6 e6 f#6:4 _:4',
        bass: '_:16 | b1:4 _:4 f#1:4 _:4 | f#1:2 _:2 f#1:2 _:2 f#1:2 f#1:2 g#1:2 a#1:2',
        drums: 'strike strikeB strikeC',
      },
    },
    verse: {
      chords: 'Bm | Bm | Em | F#7 | Bm | Em | F#7 | Bm',
      parts: {
        bal: [
          `>f#4:2 b4 b4 b4:2 c#5:2 >d5:2 c#5 b4 c#5:2 b4:2 | >f#5:2 f#5 e5 d5:2 c#5:2 >b4:4 f#4:4 | >g4:2 b4 b4 e5:2 d5:2 >b4:2 g4 b4 e5:4 | >a#4:2 c#5 c#5 e5:2 c#5:2 >f#4:4 f#4:2 a#4:2 |
           >b4:2 d5 d5 f#5:2 d5:2 >b4:2 d5 f#5 b5:4 | >g5:2 f#5 e5 b5:2 g5:2 >e5:4 *g5:4 | >f#5:2 e5 d5 c#5:2 e5:2 >c#5:2 b4 a#4 c#5:2 a#4:2 | >b4:4 f#4:4 >b4:4 _:4`,
          `>f#4:2 b4 b4 b4 c#5 b4 a#4 >b4 c#5 d5 c#5 b4 c#5 d5 e5 | >f#5 g5 f#5 e5 d5 e5 d5 c#5 >b4:4 f#4:4 | >g4:2 b4 b4 e5 f#5 e5 d5 >b4 c#5 d5 b4 e5:4 | >a#4:2 c#5 c#5 e5 f#5 e5 c#5 >f#4:4 f#4:2 a#4:2 |
           >b4:2 d5 d5 f#5 g5 f#5 d5 >b4 d5 f#5 a5 b5:4 | >g5 b5 g5 e5 b5 g5 e5 b4 >e5:4 *g5:4 | >f#5 g5 f#5 e5 d5 c#5 e5 d5 >c#5 b4 a#4 b4 c#5:2 a#4:2 | >b4:4 f#4:4 >b4:4 _:4`,
          `*f#5:8 *d5:8 | *f#5:8 *b5:8 | *g5:8 *e5:8 | *f#5:8 *c#5:8 | *f#5:8 *b5:8 | *g5:8 *b5:8 | *f#5:8 *e5:8 | *d5:12 _:4`,
        ],
        acc: [
          null,
          null,
          `>f#4:2 b4 b4 b4:2 c#5:2 >d5:2 c#5 b4 c#5:2 b4:2 | >f#5:2 f#5 e5 d5:2 c#5:2 >b4:4 f#4:4 | >g4:2 b4 b4 e5:2 d5:2 >b4:2 g4 b4 e5:4 | >a#4:2 c#5 c#5 e5:2 c#5:2 >f#4:4 f#4:2 a#4:2 |
           >b4:2 d5 d5 f#5:2 d5:2 >b4:2 d5 f#5 b5:4 | >g5:2 f#5 e5 b5:2 g5:2 >e5:4 g5:4 | >f#5:2 e5 d5 c#5:2 e5:2 >c#5:2 b4 a#4 c#5:2 a#4:2 | >b4:4 f#4:4 >b4:4 _:4`,
        ],
        chop: {
          comp: '..7...7...7...7.|..7...7...7..67.',
          low: 57,
          high: 74,
          count: 3,
          len: 0.25,
          strum: 5,
        },
        squeeze: [null, { comp: '..5...5...5...5.', low: 54, high: 70, count: 3, len: 0.22 }, null],
        bass: [
          `b1:2 _:2 f#1:2 _:2 b1:2 _:2 f#1:2 _:2 | b1:2 _:2 f#1:2 _:2 b1:2 _:2 d2:2 _:2 | e2:2 _:2 b1:2 _:2 e2:2 _:2 b1:2 _:2 | f#1:2 _:2 c#2:2 _:2 f#1:2 _:2 a#1:2 _:2 |
           b1:2 _:2 f#1:2 _:2 b1:2 _:2 f#1:2 _:2 | e2:2 _:2 b1:2 _:2 e2:2 _:2 g1:2 _:2 | f#1:2 _:2 c#2:2 _:2 f#1:2 _:2 a#1:2 _:2 | b1:4 f#1:4 b1:4 _:4`,
          `b1:2 _:2 f#1:2 _:2 b1:2 _:2 c#2:2 _:2 | d2:2 _:2 c#2:2 _:2 b1:2 _:2 f#1:2 _:2 | e2:2 _:2 b1:2 _:2 g1:2 _:2 b1:2 _:2 | c#2:2 _:2 a#1:2 _:2 f#1:2 _:2 a#1:2 _:2 |
           b1:2 _:2 d2:2 _:2 f#2:2 _:2 d2:2 _:2 | e2:2 _:2 b1:2 _:2 g1:2 _:2 e1:2 _:2 | f#1:2 _:2 a#1:2 _:2 c#2:2 _:2 f#1:2 _:2 | b1:4 f#1:4 b1:4 _:4`,
        ],
        drums: [
          'gallop gallop gallop gallop gallop gallop gallop fillA',
          'polka polka polka polka polka polka polka fillB',
        ],
      },
    },
    chorus: {
      chords: 'D | A7 | Bm | F#m | G | D | Em | F#7',
      parts: {
        bal: [
          `>*a4:4 *d5:4 *f#5:6 e5:2 | *e5:4 *c#5:4 *a4:8 | >*b4:4 *d5:4 *f#5:6 g5:2 | *f#5:4 *c#5:4 *a4:8 |
           >*g5:4 f#5:2 e5:2 *d5:4 *b4:4 | *f#5:4 e5:2 d5:2 *a4:8 | >*g5:4 *b5:4 *e5:4 *g5:4 | *f#5:6 e5:2 *c#5:4 *a#4:4`,
          `_:8 a5 f#5 d5 f#5 a5:4 | _:8 g5 e5 c#5 e5 a5:4 | _:8 b5 f#5 d5 f#5 b5:4 | _:8 a5 f#5 c#5 f#5 a5:4 |
           _:8 b5 g5 d5 g5 b5:4 | _:8 a5 f#5 d5 f#5 a5:4 | >g5 b5 g5 e5 g5 b5 g5 e5 b5:4 g5:4 | >f#5 e5 c#5 a#4 c#5 e5 f#5 e5 *f#5:8`,
          `>a4 a4 a4 a4 d5 d5 d5 d5 f#5 f#5 f#5 f#5 f#5 f#5 e5 e5 | >e5 e5 e5 e5 c#5 c#5 c#5 c#5 a4 a4 a4 a4 a4:4 | >b4 b4 b4 b4 d5 d5 d5 d5 f#5 f#5 f#5 f#5 f#5 f#5 g5 g5 | >f#5 f#5 f#5 f#5 c#5 c#5 c#5 c#5 a4 a4 a4 a4 a4:4 |
           >g5 g5 g5 g5 f#5 f#5 e5 e5 d5 d5 d5 d5 b4 b4 b4 b4 | >f#5 f#5 f#5 f#5 e5 e5 d5 d5 a4 a4 a4 a4 a4:4 | >g5 g5 b5 b5 g5 g5 b5 b5 e5 e5 g5 g5 e5 e5 g5 g5 | *f#5:6 e5:2 *c#5:4 *a#4:4`,
        ],
        acc: [
          `_:16 | _:8 e4 g4 a4 c#5 e5:4 | _:16 | _:8 f#4 a4 c#5 a4 f#4:4 | _:16 | _:8 d4 f#4 a4 d5 f#5:4 | _:16 | _:16`,
          `>${LOW} | >e5:4 c#5:4 a4:8 | >b4:4 d5:4 f#5:6 g5:2 | >f#5:4 c#5:4 a4:8 |
           >g5:4 f#5:2 e5:2 d5:4 b4:4 | >f#5:4 e5:2 d5:2 a4:8 | >g5:4 b5:4 e5:4 g5:4 | >f#5:6 e5:2 c#5:4 a#4:4`,
          null,
        ],
        cel: [
          null,
          `>a5:4 d6:4 f#6:6 e6:2 | e6:4 c#6:4 a5:8 | >b5:4 d6:4 f#6:6 g6:2 | f#6:4 c#6:4 a5:8 | _:16 | _:16 | _:16 | _:8 f#6:2 e6:2 c#6:2 a#5:2`,
          `_:8 d6 f#6 a6 f#6 d6:4 | _:8 c#6 e6 g6 e6 c#6:4 | _:8 d6 f#6 b6 f#6 d6:4 | _:8 c#6 f#6 a6 f#6 c#6:4 | _:8 b5 d6 g6 d6 b5:4 | _:8 a5 d6 f#6 d6 a5:4 | _:16 | _:8 f#6 e6 c#6 a#5 f#5:4`,
        ],
        chop: { comp: '..7..37...7..37.', low: 57, high: 74, count: 3, len: 0.22, strum: 5 },
        squeeze: [
          { comp: '6-....6-6-....6-|6-....6-6-....55', low: 54, high: 70, count: 3, len: 0.4 },
          null,
          { comp: '..6...6...6...6.', low: 54, high: 70, count: 3, len: 0.25 },
        ],
        bass: `d2:2 _:2 a1:2 _:2 d2:2 _:2 f#1:2 _:2 | a1:2 _:2 e1:2 _:2 a1:2 _:2 c#2:2 _:2 | b1:2 _:2 f#1:2 _:2 b1:2 _:2 d2:2 _:2 | f#1:2 _:2 c#2:2 _:2 f#1:2 _:2 a1:2 _:2 |
           g1:2 _:2 d2:2 _:2 g1:2 _:2 b1:2 _:2 | d2:2 _:2 a1:2 _:2 d2:2 _:2 a1:2 _:2 | e2:2 _:2 b1:2 _:2 g1:2 _:2 e1:2 _:2 | f#1:2 _:2 c#2:2 _:2 f#1:2 f#1:2 g#1:2 a#1:2`,
        drums: [
          'fair fair fair fair fair fair fair fillA',
          'fair fair fair fair fair fair push fillB',
        ],
      },
    },
    // Out of the town: bells, hooves, two balalaikas side by side.
    troika: {
      chords: 'Bm | Bm | A | A | G | G | F#7 | F#7',
      parts: {
        bal: [
          `>f#5:2 f#5 f#5 f#5:2 g5:2 >f#5:4 d5:4 | d5:2 d5 d5 e5:2 f#5:2 d5:8 | >e5:2 e5 e5 e5:2 f#5:2 >e5:4 c#5:4 | c#5:2 c#5 c#5 d5:2 e5:2 c#5:8 |
           >d5:2 d5 d5 d5:2 e5:2 >d5:4 b4:4 | b4:2 b4 b4 c#5:2 d5:2 b4:8 | >c#5:2 c#5 c#5 d5:2 e5:2 >f#5:4 e5:4 | c#5:2 c#5 e5 f#5:2 e5:2 c#5:4 a#4:4`,
          `>f#5:2 b5 f#5 f#5:2 g5:2 >f#5 e5 d5 e5 f#5:4 | d5:2 f#5 d5 e5:2 f#5:2 *b5:8 | >e5:2 a5 e5 e5:2 f#5:2 >e5 d5 c#5 d5 e5:4 | c#5:2 e5 c#5 d5:2 e5:2 *a5:8 |
           >d5:2 g5 d5 d5:2 e5:2 >d5 c#5 b4 c#5 d5:4 | b4:2 d5 b4 c#5:2 d5:2 *g5:8 | >c#5:2 e5 c#5 d5:2 e5:2 >f#5 g5 f#5 e5 c#5:4 | f#5 e5 c#5 e5 f#5 e5 c#5 e5 a#4:4 f#4:4`,
        ],
        second: `>d5:2 d5 d5 d5:2 e5:2 >d5:4 b4:4 | b4:2 b4 b4 c#5:2 d5:2 b4:8 | >c#5:2 c#5 c#5 c#5:2 d5:2 >c#5:4 a4:4 | a4:2 a4 a4 b4:2 c#5:2 a4:8 |
           >b4:2 b4 b4 b4:2 c#5:2 >b4:4 g4:4 | g4:2 g4 g4 a4:2 b4:2 g4:8 | >a#4:2 a#4 a#4 b4:2 c#5:2 >c#5:4 a#4:4 | a#4:2 a#4 c#5 c#5:2 c#5:2 a#4:4 f#4:4`,
        acc: [
          null,
          `_:16 | _:8 b4 d5 f#5 d5 b4:4 | _:16 | _:8 a4 c#5 e5 c#5 a4:4 | _:16 | _:8 g4 b4 d5 b4 g4:4 | _:16 | _:16`,
        ],
        bass: `b1:4 b1:4 b1:4 f#1:4 | b1:4 b1:4 b1:4 b1:4 | a1:4 a1:4 a1:4 e1:4 | a1:4 a1:4 a1:4 a1:4 | g1:4 g1:4 g1:4 d2:4 | g1:4 g1:4 g1:4 g1:4 | f#1:4 f#1:4 f#1:4 c#2:4 | f#1:4 f#1:4 f#1:4 a#1:4`,
        drums: [
          'trot trot trot trot gallop gallop gallop fillB',
          'gallop gallop gallop gallop polka polka polka fillB',
        ],
      },
    },
    solo: {
      chords: 'Bm | Em | A7 | D | G | Em | F#7 | Bm',
      parts: {
        acc: [
          `>b4 d5 f#5 d5 b4 d5 f#5 b5 >a5 f#5 d5 f#5 b4:4 | >g5 e5 b4 e5 g5 b5 g5 e5 >g5 f#5 e5 d5 e5:4 | >e5 c#5 a4 c#5 e5 g5 e5 c#5 >g5 f#5 e5 c#5 a4:4 | >f#5 d5 a4 d5 f#5 a5 f#5 d5 >a5 g5 f#5 e5 d5:4 |
           >d5 b4 g4 b4 d5 g5 d5 b4 >g5 f#5 g5 a5 b5:4 | >b5 g5 e5 g5 b5 g5 e5 b4 >e5 f#5 g5 f#5 e5:4 | >f#5 e5 c#5 a#4 c#5 e5 f#5 e5 >g5 f#5 e5 d5 c#5 b4 a#4 c#5 | >b4:2 f#4:2 >b4:2 d5:2 >b4:4 _:4`,
          null,
        ],
        bal: [
          null,
          `>b4 b4 d5 d5 f#5 f#5 d5 d5 >b5 b5 f#5 f#5 d5:4 | >e5 e5 g5 g5 b5 b5 g5 g5 >f#5 g5 f#5 e5 b4:4 | >c#5 c#5 e5 e5 g5 g5 e5 e5 >a5 g5 f#5 e5 c#5:4 | >d5 d5 f#5 f#5 a5 a5 f#5 f#5 >b5 a5 g5 f#5 d5:4 |
           >b4 d5 g5 b5 g5 d5 b4 d5 >g5 a5 b5 a5 g5:4 | >e5 g5 b5 g5 e5 g5 b5 g5 >f#5 e5 d5 e5 b4:4 | >a#4 c#5 e5 f#5 e5 c#5 a#4 c#5 >f#5 g5 f#5 e5 d5 c#5 b4 a#4 | >b4:2 f#4:2 >b4:2 d5:2 >b4:4 _:4`,
        ],
        chop: {
          comp: '..7...7...7...7.|..7...7...7..67.',
          low: 57,
          high: 74,
          count: 3,
          len: 0.25,
          strum: 5,
        },
        bass: `b1:2 _:2 f#1:2 _:2 b1:2 _:2 d2:2 _:2 | e2:2 _:2 b1:2 _:2 e2:2 _:2 g1:2 _:2 | a1:2 _:2 e1:2 _:2 a1:2 _:2 c#2:2 _:2 | d2:2 _:2 a1:2 _:2 d2:2 _:2 f#1:2 _:2 |
           g1:2 _:2 d2:2 _:2 g1:2 _:2 b1:2 _:2 | e2:2 _:2 b1:2 _:2 g1:2 _:2 e1:2 _:2 | f#1:2 _:2 c#2:2 _:2 f#1:2 _:2 a#1:2 _:2 | b1:4 f#1:4 b1:4 _:4`,
        drums: [
          'polka polka polka polka polka polka polka fillA',
          'polka polka polka fillA polka polka polka fillB',
        ],
      },
    },
    // The dance: slow and heavy, faster in every bar.
    whirl: {
      chords: 'Bm | Bm | F#7 | F#7 | G | D | Em F#7 | Bm',
      pace: [0.6, 0.64, 0.69, 0.75, 0.82, 0.89, 0.96, 1],
      parts: {
        second: [
          `>b3:2 d4:2 f#4:2 d4:2 >b3:2 d4:2 f#4:4 | >b3:2 d4:2 f#4:2 g4:2 >f#4:2 e4:2 d4:4 | >c#4:2 e4:2 f#4:2 e4:2 >c#4:2 e4:2 f#4:4 | >c#4:2 e4:2 a#4:2 g4:2 >f#4:2 e4:2 c#4:4 |
           >g4:2 b4:2 d5:2 b4:2 >g4:2 b4:2 d5:4 | >f#4:2 a4:2 d5:2 a4:2 >f#4:2 a4:2 d5:4 | >g4:2 b4:2 e5:2 b4:2 >f#4:2 a#4:2 e5:2 c#5:2 | >b4:4 f#4:4 >b4:2 f#4 f#4 b4:4`,
        ],
        bal: [
          `_:16 | _:16 | _:16 | _:16 | >g5:2 d5 d5 g5:2 b5:2 >g5:4 d5:4 | >f#5:2 d5 d5 f#5:2 a5:2 >f#5:4 d5:4 | >g5 f#5 e5 f#5 g5 a5 b5 g5 >f#5 e5 c#5 e5 f#5 e5 c#5 a#4 | >b4:4 f#4:4 >b4:4 _:4`,
          `>b4:4 f#4:4 >b4:4 f#4:4 | >b4 c#5 d5 c#5 b4:4 >f#5:4 f#4:4 | >c#5:4 f#4:4 >c#5:4 f#4:4 | >c#5 d5 e5 d5 c#5:4 >a#4:4 f#4:4 |
           >g5 b5 g5 d5 g5 b5 g5 d5 >b5:4 g5:4 | >f#5 a5 f#5 d5 f#5 a5 f#5 d5 >a5:4 f#5:4 | >g5 f#5 e5 f#5 g5 a5 b5 g5 >f#5 e5 c#5 e5 f#5 e5 c#5 a#4 | >b4:4 f#4:4 >b4:4 _:4`,
        ],
        squeeze: {
          comp: '....5.......5...|....5...5...5...',
          low: 54,
          high: 70,
          count: 3,
          len: 0.3,
        },
        bass: `b1:4 _:4 f#1:4 _:4 | b1:4 _:4 f#1:4 _:4 | f#1:4 _:4 c#2:4 _:4 | f#1:4 _:4 a#1:4 _:4 | g1:4 d2:4 g1:4 b1:4 | d2:4 a1:4 d2:4 a1:4 | e2:2 _:2 b1:2 _:2 f#1:2 _:2 a#1:2 _:2 | b1:4 f#1:4 b1:4 _:4`,
        drums: [
          'knees knees knees knees kneesB kneesB kneesC fillB',
          'knees knees kneesB kneesB kneesC kneesC kneesC fillB',
        ],
      },
    },
    // A glass ball with a town in it.
    globe: {
      chords: 'D | A7 | Bm | F#m | G | D | Em | F#7',
      parts: {
        cel: `a5:4 d6:4 f#6:6 e6:2 | e6:4 c#6:4 a5:8 | b5:4 d6:4 f#6:6 g6:2 | f#6:4 c#6:4 a5:8 |
           g6:4 f#6:2 e6:2 d6:4 b5:4 | f#6:4 e6:2 d6:2 a5:8 | g6:4 b5:4 e6:4 g6:4 | f#6:6 e6:2 c#6:4 a#5:4`,
        second: [
          '(d4:2 (f#4:2 (a4:2 (f#4:2 (d4:2 (f#4:2 (a4:4 | (c#4:2 (e4:2 (g4:2 (e4:2 (c#4:2 (e4:2 (a4:4 | (b3:2 (d4:2 (f#4:2 (d4:2 (b3:2 (d4:2 (f#4:4 | (a3:2 (c#4:2 (f#4:2 (c#4:2 (a3:2 (c#4:2 (f#4:4 | (g3:2 (b3:2 (d4:2 (b3:2 (g3:2 (b3:2 (d4:4 | (a3:2 (d4:2 (f#4:2 (d4:2 (a3:2 (d4:2 (f#4:4 | (g3:2 (b3:2 (e4:2 (b3:2 g3:2 b3:2 e4:4 | >c#4 c#4 e4 e4 f#4 f#4 a#4 a#4 c#5 c#5 e5 e5 >f#5:4',
        ],
        bass: '(d2:12 _:4 | (a1:12 _:4 | (b1:12 _:4 | (f#1:12 _:4 | (g1:12 _:4 | (d2:12 _:4 | (e2:8 b1:4 g1:4 | f#1:4 f#1:4 f#1:4 f#1:2 a#1:2',
        drums: 'globeB globe globeB globe globeB globe trot push',
      },
    },
    rise: {
      chords: 'F#7 | F#7',
      parts: {
        bal: '>c#5 a#4 f#4 a#4 >c#5 a#4 f#4 a#4 >e5 c#5 a#4 c#5 >e5 c#5 a#4 c#5 | >f#5 e5 c#5 e5 >f#5 e5 c#5 e5 *>f#5:8',
        bass: 'f#1:4 f#1:4 f#1:4 f#1:4 | f#1:2 f#1:2 f#1:2 f#1:2 g#1:2 g#1:2 a#1:2 a#1:2',
        drums: 'strikeC push',
      },
    },
    lastVerse: {
      chords: 'Bm | Bm | Em | F#7 | Bm | Em | F#7 | Bm',
      parts: {
        bal: `>f#5:2 b5 b5 b5:2 a#5:2 >b5 a5 f#5 a5 b5:4 | >f#5 g5 f#5 e5 d5 e5 d5 c#5 >b4:4 f#5:4 | >g5:2 b5 b5 b5:2 a5:2 >g5 f#5 e5 f#5 g5:4 | >f#5 e5 c#5 e5 f#5 e5 c#5 a#4 >f#5:4 f#5:4 |
           >f#5:2 b5 b5 b5:2 a#5:2 >b5 a5 f#5 d5 b5:4 | >g5 b5 g5 e5 b5 g5 e5 b4 >e5:4 g5:4 | >f#5 g5 f#5 e5 d5 c#5 e5 d5 >c#5 b4 a#4 b4 c#5 e5 c#5 a#4 | >b4:4 f#4:4 >b4:4 _:4`,
        acc: `>f#4:2 b4 b4 b4:2 c#5:2 >d5:2 c#5 b4 c#5:2 b4:2 | >f#5:2 f#5 e5 d5:2 c#5:2 >b4:4 f#4:4 | >g4:2 b4 b4 e5:2 d5:2 >b4:2 g4 b4 e5:4 | >a#4:2 c#5 c#5 e5:2 c#5:2 >f#4:4 f#4:2 a#4:2 |
           >b4:2 d5 d5 f#5:2 d5:2 >b4:2 d5 f#5 b5:4 | >g5:2 f#5 e5 b5:2 g5:2 >e5:4 g5:4 | >f#5:2 e5 d5 c#5:2 e5:2 >c#5:2 b4 a#4 c#5:2 a#4:2 | >b4:4 f#4:4 >b4:4 _:4`,
        chop: {
          comp: '..8.6.8...8.6.8.|..8.6.8...8.6.88',
          low: 57,
          high: 74,
          count: 3,
          len: 0.2,
          strum: 4,
        },
        bass: `b1:2 b1:2 f#1:2 f#1:2 b1:2 b1:2 f#1:2 f#1:2 | b1:2 b1:2 f#1:2 f#1:2 b1:2 b1:2 d2:2 d2:2 | e2:2 e2:2 b1:2 b1:2 e2:2 e2:2 b1:2 b1:2 | f#1:2 f#1:2 c#2:2 c#2:2 f#1:2 f#1:2 a#1:2 a#1:2 |
           b1:2 b1:2 f#1:2 f#1:2 b1:2 b1:2 f#1:2 f#1:2 | e2:2 e2:2 b1:2 b1:2 e2:2 e2:2 g1:2 g1:2 | f#1:2 f#1:2 c#2:2 c#2:2 f#1:2 f#1:2 a#1:2 a#1:2 | b1:4 f#1:4 b1:4 f#1:4`,
        drums: 'race race race fillA race race race fillB',
      },
    },
    lastChorus: {
      chords: 'D | A7 | Bm | F#m | G | D | Em | F#7',
      parts: {
        bal: `>a4 a4 a4 a4 d5 d5 d5 d5 f#5 f#5 f#5 f#5 f#5 f#5 e5 e5 | >e5 e5 e5 e5 c#5 c#5 c#5 c#5 a4 c#5 e5 g5 a5:4 | >b4 b4 b4 b4 d5 d5 d5 d5 f#5 f#5 f#5 f#5 f#5 f#5 g5 g5 | >f#5 f#5 f#5 f#5 c#5 c#5 c#5 c#5 a4 c#5 f#5 a5 c#5:4 |
           >g5 g5 g5 g5 f#5 f#5 e5 e5 d5 d5 d5 d5 b4 b4 b4 b4 | >f#5 f#5 f#5 f#5 e5 e5 d5 d5 a4 d5 f#5 a5 d5:4 | >g5 g5 b5 b5 g5 g5 b5 b5 e5 e5 g5 g5 e5 e5 g5 g5 | >f#5 f#5 f#5 f#5 f#5 f#5 e5 e5 c#5 c#5 c#5 c#5 a#4 a#4 a#4 a#4`,
        acc: `>${LOW} | >e5:4 c#5:4 a4:8 | >b4:4 d5:4 f#5:6 g5:2 | >f#5:4 c#5:4 a4:8 |
           >g5:4 f#5:2 e5:2 d5:4 b4:4 | >f#5:4 e5:2 d5:2 a4:8 | >g5:4 b5:4 e5:4 g5:4 | >f#5:6 e5:2 c#5:4 a#4:4`,
        cel: `>a5:4 d6:4 f#6:6 e6:2 | e6:4 c#6:4 a5:8 | >b5:4 d6:4 f#6:6 g6:2 | f#6:4 c#6:4 a5:8 | >g6:4 f#6:2 e6:2 d6:4 b5:4 | f#6:4 e6:2 d6:2 a5:8 | >g6:4 b5:4 e6:4 g6:4 | f#6:6 e6:2 c#6:4 a#5:4`,
        chop: { comp: '..8.6.8...8.6.8.', low: 57, high: 74, count: 3, len: 0.2, strum: 4 },
        bass: `d2:2 d2:2 a1:2 a1:2 d2:2 d2:2 f#1:2 f#1:2 | a1:2 a1:2 e1:2 e1:2 a1:2 a1:2 c#2:2 c#2:2 | b1:2 b1:2 f#1:2 f#1:2 b1:2 b1:2 d2:2 d2:2 | f#1:2 f#1:2 c#2:2 c#2:2 f#1:2 f#1:2 a1:2 a1:2 |
           g1:2 g1:2 d2:2 d2:2 g1:2 g1:2 b1:2 b1:2 | d2:2 d2:2 a1:2 a1:2 d2:2 d2:2 a1:2 a1:2 | e2:2 e2:2 b1:2 b1:2 g1:2 g1:2 e1:2 e1:2 | f#1:2 f#1:2 c#2:2 c#2:2 f#1:2 f#1:2 g#1:2 a#1:2`,
        drums: 'race race race race race race push fillB',
      },
    },
    win: {
      chords: 'G A | B | G A | B | B | B',
      slow: 0.88,
      parts: {
        bal: '>*b4:4 *d5:4 *c#5:4 *e5:4 | >f#5 f#5 f#5 f#5 d#5 d#5 d#5 d#5 b4 d#5 f#5 b5 *f#5:4 | >*b5:4 *g5:4 *a5:4 *c#5:4 | >b4+d#5+f#5:6 >b4+d#5+f#5:6 >b4+d#5+f#5:4 | *>d#5+b5:16 | -:16',
        acc: '>g4+b4:4 b4+d5:4 a4+c#5:4 c#5+e5:4 | >d#5+f#5:8 b4+d#5:8 | >d5+g5:8 e5+a5:8 | >d#5+f#5+b5:6 >d#5+f#5+b5:6 >d#5+f#5+b5:4 | >d#5+f#5+b5:12 _:4 | _:16',
        cel: 'g5 b5 d6 g6 d6 b5 g5 b5 a5 c#6 e6 a6 e6 c#6 a5 c#6 | f#6:4 d#6:4 b5 d#6 f#6 b6 f#6:4 | g6:4 b6:4 a6:4 e6:4 | b5 d#6 f#6 b6 f#6 d#6 b5 d#6 f#6 b6 f#6 d#6 b6:4 | (d#6:4 (f#6:4 (b6:8 | _:16',
        bass: 'g1:2 g1:2 d2:2 d2:2 a1:2 a1:2 e2:2 e2:2 | b1:2 b1:2 f#1:2 f#1:2 b1:2 b1:2 d#2:2 d#2:2 | g1:2 g1:2 b1:2 b1:2 a1:2 a1:2 c#2:2 c#2:2 | b1:6 b1:6 b1:4 | b1:16 | -:16',
        drums: 'race peal race shots hit toll',
      },
    },
    podium: {
      chords: 'G | D | Em F#7 | Bm | Bm',
      slow: 0.82,
      parts: {
        bal: '>*g5:4 f#5:2 e5:2 *d5:4 *b4:4 | *f#5:4 e5:2 d5:2 *a4:8 | *g5:4 *e5:4 *c#5:4 *a#4:4 | *>b4:12 _:4 | _:16',
        squeeze: {
          comp: '6-....6-6-....6-|6-....6-6-....6-|6-----..6-----..|6-----------....|................',
          low: 54,
          high: 70,
          count: 3,
        },
        cel: '_:16 | _:8 a5 d6 f#6 d6 a5:4 | _:16 | _:8 (f#5 (b5 (d6 (f#6 (b6:4 | _:16',
        bass: 'g1:2 _:2 d2:2 _:2 g1:2 _:2 b1:2 _:2 | d2:2 _:2 a1:2 _:2 d2:2 _:2 a1:2 _:2 | e2:4 b1:4 f#1:4 a#1:4 | b1:16 | -:16',
        drums: 'gallop gallop trot toll none',
      },
    },
    lost: {
      chords: 'Em | Bm | F#7 | Bm',
      slow: 0.58,
      parts: {
        acc: '~g4:6 f#4:2 e4:8 | ~d5:6 c#5:2 b4:8 | c#5:4 b4:4 %~a#4:7 _ | _:16',
        second: '(e4:4 (g4:4 (b4:8 | (b3:4 (d4:4 (f#4:8 | (a#3:4 (c#4:4 (e4:8 | _:8 (b3+f#4:8',
        bass: 'e2:12 _:4 | b1:12 _:4 | f#1:12 _:4 | _:8 b1:8',
        drums: 'snow snow toll none',
      },
    },
    calmChorus: {
      pace: 0.52,
      chords: 'D | A7 | Bm | F#m | G | D | Em | F#7',
      parts: {
        cel: [
          `(a5:4 (d6:4 (f#6:6 (e6:2 | (e6:4 (c#6:4 (a5:8 | (b5:4 (d6:4 (f#6:6 (g6:2 | (f#6:4 (c#6:4 (a5:8 |
           (g6:4 (f#6:2 (e6:2 (d6:4 (b5:4 | (f#6:4 (e6:2 (d6:2 (a5:8 | (g6:4 (b5:4 (e6:4 (g6:4 | (f#6:6 (e6:2 (c#6:4 (a#5:4`,
          '_:16 | _:8 (e6 (g6 (a6:6 | _:16 | _:8 (c#6 (f#6 (a6:6 | _:16 | _:8 (d6 (f#6 (a6:6 | _:16 | _:16',
        ],
        acc: [
          null,
          `(${LOW.replaceAll(' ', ' (')} | (e5:4 (c#5:4 (a4:8 | (b4:4 (d5:4 (f#5:6 (g5:2 | (f#5:4 (c#5:4 (a4:8 |
           (g5:4 (f#5:2 (e5:2 (d5:4 (b4:4 | (f#5:4 (e5:2 (d5:2 (a4:8 | (g5:4 (b4:4 (e5:4 (g5:4 | (f#5:6 (e5:2 (c#5:4 (a#4:4`,
        ],
        second: { roll: '0.1.2.1.', low: 57, high: 74, count: 3, v: 0.5, len: 0.7 },
        bass: '(d2:16 | (a1:16 | (b1:16 | (f#1:16 | (g1:16 | (d2:16 | (e2:16 | (f#1:16',
        drums: 'snow',
      },
    },
    calmVerse: {
      pace: 0.52,
      chords: 'Bm | Bm | Em | F#7 | Bm | Em | F#7 | Bm',
      parts: {
        bal: [
          `(f#4:4 (b4:4 (d5:4 (c#5:2 (b4:2 | (f#5:4 (d5:4 (b4:8 | (g4:4 (b4:4 (e5:4 (d5:2 (b4:2 | (a#4:4 (c#5:4 (f#4:8 |
           (b4:4 (d5:4 (f#5:4 (b5:4 | (g5:4 (f#5:2 (e5:2 (b4:8 | (f#5:2 (e5:2 (c#5:4 (a#4:4 (c#5:4 | (b4:12 _:4`,
        ],
        squeeze: { comp: '3-------........', low: 54, high: 70, count: 3 },
        bass: '(b1:16 | (b1:16 | (e2:16 | (f#1:16 | (b1:16 | (e2:16 | (f#1:16 | (b1:16',
        drums: 'snow',
      },
    },
  },
  forms: {
    calm: ['calmChorus', 'calmVerse', 'calmChorus'],
    grid: ['grid'],
    road: [
      'verse',
      'verse',
      'chorus',
      'troika',
      'verse',
      'solo',
      'chorus',
      'whirl',
      'verse',
      'chorus',
      'globe',
      'troika',
      'solo',
      'whirl',
      'chorus',
    ],
    last: ['rise', 'lastVerse', 'lastChorus', 'lastVerse', 'lastChorus'],
    win: ['win'],
    podium: ['podium'],
    lost: ['lost'],
  },
}
