// Sandbar. A beach band in a garage: one low guitar with too much spring, floor toms, a thin
// organ. The tune runs down the minor scale and turns on the sharp seventh (a a b c b a, e e g# a).
// In the chorus the clouds go: the same rhythm in major, the pick trembling on every long note.
export const sandbar = {
  id: 'sandbar',
  name: 'Wet Sand',
  bpm: 166,
  trim: -3.6,
  beats: 4,
  lift: 2,
  land: ['tomC', 'crash'],
  room: { kind: 'spring', seconds: 1.9 },
  // mix: twang=-7 deep=-9 strum=-13 bass=-8 kick=-9.5 snare=-11.5 ride=-20 crash=-18 tomA=-15 tomB=-13.5 tomC=-11.5 combo=-15 stab=-14 chug=-15 shaker=-22 clap=-19 rim=-20
  players: {
    twang: {
      voice: 'twang',
      touch: [0.5, 0.85],
      gain: -11,
      pan: 0.05,
      room: 0.55,
      part: 'lead',
      late: 2,
      loose: 5,
    },
    deep: { voice: 'twang', gain: -8, pan: -0.3, room: 0.5, part: 'comp', late: 4, loose: 6 },
    strum: {
      voice: 'twang',
      gain: -17.5,
      pan: 0.45,
      room: 0.3,
      part: 'comp',
      every: 3,
      life: 1,
      loose: 5,
    },
    chug: { voice: 'mute', gain: -10, pan: 0.45, room: 0.18, part: 'comp', loose: 4 },
    combo: { voice: 'combo', gain: -20, pan: -0.45, room: 0.2, part: 'spark', loose: 5 },
    stab: { voice: 'combo', gain: -16, pan: -0.45, room: 0.25, part: 'comp', loose: 5 },
    bass: { voice: 'pick', gain: -7, room: 0.03, part: 'bass', late: 1, loose: 4 },
    kick: {
      voice: 'kick',
      drum: 1,
      gain: -6,
      room: 0.04,
      part: 'beat',
      loose: 3,
      sound: { f: 58, ring: 0.3, click: 2900 },
    },
    snare: {
      voice: 'snare',
      drum: 1,
      gain: -4.5,
      pan: 0.08,
      room: 0.16,
      part: 'beat',
      late: 3,
      loose: 4,
      sound: { f: 205 },
    },
    ride: {
      voice: 'ride',
      drum: 1,
      gain: -13,
      pan: -0.35,
      room: 0.04,
      part: 'top',
      late: -3,
      loose: 4,
    },
    crash: { voice: 'crash', drum: 1, gain: -8.5, pan: 0.3, room: 0.08, part: 'beat', loose: 3 },
    tomA: { voice: 'tom', m: 56, drum: 1, gain: -14, pan: 0.3, room: 0.2, part: 'beat', loose: 5 },
    tomB: { voice: 'tom', m: 49, drum: 1, gain: -8, pan: 0.02, room: 0.2, part: 'beat', loose: 5 },
    tomC: {
      voice: 'tom',
      m: 41,
      drum: 1,
      gain: -9.5,
      pan: -0.3,
      room: 0.18,
      part: 'beat',
      loose: 4,
    },
    clap: { voice: 'clap', drum: 1, gain: -9, pan: -0.5, room: 0.25, part: 'spark', loose: 9 },
    rim: { voice: 'rim', drum: 1, gain: -13.5, pan: 0.2, room: 0.2, part: 'beat', loose: 4 },
    shaker: { voice: 'shaker', drum: 1, gain: -20, pan: 0.5, room: 0.05, part: 'top', loose: 6 },
  },
  drums: {
    // The surf beat: one, two-and, three-and, four.
    surf: {
      kick: '8.......7.8.....',
      snare: '....8.6.....8...|....8.6.....8..4',
      ride: '7.4.7.4.7.4.7.4.',
    },
    tribe: {
      kick: '8.....7.8.......',
      tomC: '7.4.7.4.7.4.7.55|7.4.7.4.7.447.4.',
      tomB: '......6.......6.',
      snare: '....7.......7...',
    },
    fillA: { kick: '8.......8.......', snare: '....8.6.7777....', tomA: '............8877' },
    fillB: {
      kick: '8...8...8...8...',
      snare: '8877............',
      tomA: '....8877........',
      tomB: '........8877....',
      tomC: '............8899',
    },
    fast: {
      crash: '7...............|................',
      kick: '8...8...8...8...',
      snare: '..7...7...7...7.',
      ride: '8...6...8...6...',
      clap: '....6.......6...',
    },
    surge: { kick: '8...8...8...8...', snare: '5555666677778889' },
    wipe: { kick: '8...8...8...8...', tomC: '8464846484648464', tomB: '......5.......5.' },
    wipeB: {
      kick: '8...8...8...8...',
      tomB: '8464....8464....',
      tomA: '....8464........',
      tomC: '............9977',
    },
    wipeC: { kick: '8...8...8...8...', snare: '8..68..68..68.88' },
    half: { kick: '8.........6.....', snare: '........8.......', ride: '6...4...6...4.4.' },
    halfFill: {
      kick: '8.........6.....',
      snare: '........8.......',
      tomA: '..........6.6...',
      tomB: '............6.6.',
      tomC: '..............77',
    },
    count: { rim: '8.......8.......' },
    count4: { rim: '8...8...8...8...' },
    crashOne: { crash: '8...............', kick: '9...............', snare: '8...............' },
    shots: { kick: '9.....9.....9...', snare: '8.....8.....8...', crash: '7...........7...' },
    slow: { kick: '6.........4.....', snare: '........5.......', ride: '4...3...4...3...' },
    none: { kick: '................' },
    sandy: { shaker: '4.2.6.2.4.2.6.23', rim: '........4.......', kick: '4.........3.....' },
  },
  sections: {
    grid: {
      chords: 'Am | Am | Am | E7 | E7',
      parts: {
        deep: 'a2:8 | a2:4 _:4 | a2 a2 b2 c3 _:4 | b2:8 | e2 e2 g#2 g#2 b2 b2 d3 d3',
        chug: '_:8 | _:8 | a2 a2 a2 a2 a2 a2 a2 a2 | e2 e2 e2 e2 e2 e2 e2 e2 | _:8',
        drums: 'count count tribe tribe fillB',
      },
    },
    riff: {
      chords: 'Am | Am | Am | F | Dm | Am | E7 | Am',
      parts: {
        twang: [
          `>a3:2 a3 b3 c4:2 b3 a3 | e3:2 e3 g#3 ~a3:4 | >a3:2 a3 b3 c4:2 d4 c4 | b3 a3 g#3 a3 ~f3:4 |
           >d4:2 d4 e4 f4:2 e4 d4 | c4:2 b3 a3 ~e4:4 | f4 e4 d4 c4 b3 a3 g#3 b3 | >a3:3 e3 a3:2 _:2`,
          `>a3:2 a3 b3 c4 d4 c4 a3 | e3:2 g#3 b3 ~a3:4 | >a3:2 a3 b3 c4 e4 d4 c4 | b3 c4 b3 a3 ~f3:4 |
           >d4 d4 e4 f4 a4:2 f4 d4 | e4:2 c4 a3 ~e4:4 | f4 f4 e4 d4 c4 b3 a3 g#3 | >a3:2 e3 g#3 a3:2 _:2`,
          `>*a3:2 a3 b3 *c4:2 b3 a3 | *e3:2 e3 g#3 *a3:4 | >*a3:2 a3 b3 *c4:2 d4 c4 | b3 a3 g#3 a3 *f3:4 |
           >*d4:2 f4 a4 *f4:2 e4 d4 | *c4:2 e4 a4 *e4:4 | *f4:2 *d4:2 *b3:2 *g#3:2 | >a3:3 e3 a3:2 _:2`,
        ],
        chug: [
          `a2 a2 a2 a2 a2 a2 a2 a2 | a2 a2 a2 a2 a2 a2 a2 a2 | a2 a2 a2 a2 a2 a2 a2 a2 | f2 f2 f2 f2 f2 f2 f2 f2 |
           d3 d3 d3 d3 d3 d3 d3 d3 | a2 a2 a2 a2 a2 a2 a2 a2 | e2 e2 e2 e2 e2 e2 g#2 b2 | a2 a2 a2 a2 a2 _ _:2`,
          `a2 a2 e3 a2 a2 e3 a2 a2 | a2 a2 e3 a2 a2 e3 a2 a2 | a2 a2 e3 a2 a2 e3 a2 a2 | f2 f2 c3 f2 f2 c3 f2 f2 |
           d3 d3 a2 d3 d3 a2 d3 d3 | a2 a2 e3 a2 a2 e3 a2 a2 | e2 e2 b2 e2 e2 b2 g#2 b2 | a2 a2 e3 a2 a2 _ _:2`,
        ],
        bass: `a1 a1 a1 a1 e2 e2 e2 e2 | a1 a1 a1 a1 e2 e2 c2 e2 | a1 a1 a1 a1 e2 e2 e2 e2 | f1 f1 f1 f1 c2 c2 a1 f1 |
           d2 d2 d2 d2 a1 a1 a1 a1 | a1 a1 a1 a1 c2 c2 b1 a1 | e1 e1 e1 e1 g#1 g#1 b1 b1 | a1 a1 e1 e1 a1:2 _:2`,
        drums: [
          'tribe tribe tribe fillA surf surf surf fillB',
          'surf surf surf fillA surf surf surf fillB',
        ],
      },
    },
    // The long notes: the pick trembles, the beat runs.
    swell: {
      chords: 'F | C | E7 | Am | Dm | Am | E7 | E7',
      parts: {
        twang: [
          '*>a4:6 *c5:2 | *g4:6 *e4:2 | *g#4:4 *b4:4 | *a4:8 | *>f4:4 *a4:4 | *e4:4 *c5:4 | *b4:4 *d5:4 | *>e5:6 %e5:2',
          '*>c5:4 *a4:4 | *e4:4 *g4:4 | *b4:4 *g#4:4 | *c5:4 *a4:4 | *>d5:4 *a4:4 | *c5:4 *e4:4 | *d5:4 *b4:4 | *>e5:6 %e5:2',
          `~a4:3 c5 ~f5:4 | ~e5:3 c5 ~g4:4 | ~b4:3 d5 ~e5:4 | ~c5:3 b4 ~a4:4 | ~d5:3 f5 ~a5:4 | ~e5:3 c5 ~a4:4 | *g#4:2 *b4:2 *d5:4 | *>e5:6 %e5:2`,
        ],
        strum: {
          comp: '7..56.5.7..56.56',
          low: 50,
          high: 67,
          count: 3,
          len: 0.55,
          strum: 9,
          top: 0.8,
        },
        combo: { comp: '7-------7-------', low: 64, high: 79, count: 2, len: 1.9, skipRoot: true },
        bass: `f1 f1 c2 c2 f2 f2 c2 a1 | c2 c2 g1 g1 c2 c2 e2 e2 | e1 e1 b1 b1 e2 e2 b1 g#1 | a1 a1 e2 e2 a2 a2 e2 c2 |
           d2 d2 a1 a1 d2 d2 f2 f2 | a1 a1 e2 e2 a2 a2 g2 e2 | e2 e2 b1 b1 g#1 g#1 b1 b1 | e1 e1 e1 e1 e1:2 e1 g#1`,
        drums: 'surf surf surf surf surf surf fillA surge',
      },
    },
    chorus: {
      chords: 'C | G | Am | Em | F | C | Dm | E7',
      parts: {
        twang: [
          `>e4:3 g4 c5:2 b4 c5 | d5:3 b4 ~g4:4 | >c5:3 b4 a4:2 e4:2 | g4:3 a4 ~b4:4 |
           >a4:3 g4 f4:2 a4:2 | g4:3 e4 ~c5:4 | f4 a4 d5:2 c5:2 a4:2 | g#4:2 b4:2 *e5:4`,
          `>e4 g4 c5 e5 _ d5 c5:2 | d5 e5 d5 b4 ~g4:4 | >c5 d5 c5 b4 a4:2 e4:2 | g4 b4 e5 d5 ~b4:4 |
           >a4 c5 f5:2 e5 c5 a4:2 | g4:2 c5 e5 ~g4:4 | a4 d5 f5:2 e5:2 d5:2 | *b4:4 *e5:4`,
          `*>e4:3 g4 *c5:2 b4 c5 | *d5:3 b4 *g4:4 | *>c5:3 b4 *a4:2 *e4:2 | *g4:3 a4 *b4:4 |
           *>f5:3 e5 *c5:2 *a4:2 | *g4:3 c5 *e5:4 | *d5:2 *a4:2 *f4:2 *a4:2 | *g#4:2 *b4:2 *e5:4`,
        ],
        deep: `c3:8 | g2:8 | a2:8 | e2:8 | f2:8 | c3:8 | d3:8 | e2:4 g#2:4`,
        strum: {
          comp: '7..56.5.7..56.56',
          low: 50,
          high: 67,
          count: 3,
          len: 0.55,
          strum: 9,
          top: 0.8,
        },
        combo: { comp: '8---6---8---6---', low: 64, high: 80, count: 2, len: 0.9, skipRoot: true },
        bass: `c2 c2 g1 g1 c2 c2 e2 e2 | g1 g1 d2 d2 g2 g2 d2 b1 | a1 a1 e2 e2 a2 a2 e2 c2 | e1 e1 b1 b1 e2 e2 b1 g1 |
           f1 f1 c2 c2 f2 f2 c2 a1 | c2 c2 g1 g1 e2 e2 c2 c2 | d2 d2 a1 a1 f2 f2 d2 d2 | e1 e1 g#1 g#1 b1 b1 d2 d2`,
        drums: [
          'fast fast fast surf fast fast fast fillB',
          'fast fast surf surf fast fast fast fillA',
        ],
      },
    },
    // The set of the wave: only drums, then a muted string that counts it in again.
    wipe: {
      chords: 'Am | Am | Am | Am | Am | Am | F | E7',
      parts: {
        chug: '_:8 | _:8 | _:8 | _:8 | a2 a2 (a2 (a2 c3 (a2 b2 (a2 | a2 a2 (a2 (a2 c3 (a2 d3 (c3 | f2 f2 (f2 (f2 a2 (f2 c3 (a2 | e2 e2 e2 e2 g#2 g#2 b2 d3',
        stab: '_:8 | _:8 | _:8 | _:8 | e4+a4 _:7 | e4+a4 _:7 | f4+a4 _:7 | e4+g#4 _:3 e4+g#4 _:3',
        bass: 'a1:2 _:6 | _:8 | a1:2 _:6 | _:6 e1 g#1 | a1:2 _:4 e1 e1 | a1:2 _:4 e1 g1 | f1:2 _:4 f1 f1 | e1 e1 e1 e1 e1 e1 e1 e1',
        drums: 'wipe wipeB wipe wipeC wipe wipeB wipe surge',
      },
    },
    // Under the water: half the beat, the arm of the guitar pressed down slowly.
    under: {
      chords: 'Am | F | Dm | E7 | Am | F | Dm | E7',
      parts: {
        deep: [
          `~a3:6 c4:2 | ~a3:6 g3:2 | ~f3:6 a3:2 | ~g#3:4 ~b3:4 | ~c4:6 e4:2 | ~a3:6 c4:2 | ~f4:4 ~d4:4 | %~e4:7 _`,
          `~e4:4 ~c4:4 | ~c4:4 ~a3:4 | ~a3:4 ~d4:4 | ~b3:8 | ~e4:4 ~a4:4 | ~f4:6 c4:2 | ~d4:4 ~f4:4 | %~g#4:7 _`,
        ],
        stab: [
          '_:4 e4+a4:2 _:2 | _:4 f4+a4:2 _:2 | _:4 f4+a4:2 _:2 | _:4 e4+g#4:2 _:2 | _:4 e4+a4:2 _:2 | _:4 f4+a4:2 _:2 | _:4 f4+a4:2 _:2 | e4+g#4+d5:6 _:2',
        ],
        bass: `a1:3 a1 _:2 e1:2 | f1:3 f1 _:2 c2:2 | d2:3 d2 _:2 a1:2 | e1:3 e1 g#1:2 b1:2 |
           a1:3 a1 _:2 g1:2 | f1:3 f1 _:2 e1:2 | d2:3 d2 a1:2 f1:2 | e1:4 _:4`,
        drums: 'half half half halfFill half half half surge',
      },
    },
    rise: {
      chords: 'E7 | E7',
      parts: {
        twang: 'e4 e4 g#4 g#4 b4 b4 d5 d5 | *>e5:8',
        chug: 'e2 e2 e2 e2 e2 e2 e2 e2 | e2 e2 g#2 g#2 b2 b2 d3 d3',
        bass: 'e1 e1 e1 e1 e1 e1 e1 e1 | e1 e1 g#1 g#1 b1 b1 d2 d2',
        drums: 'fillB surge',
      },
    },
    lastRiff: {
      chords: 'Am | Am | Am | F | Dm | Am | E7 | Am E7',
      parts: {
        twang: `>a4:2 a4 b4 c5:2 b4 a4 | e4:2 e4 g#4 *a4:4 | >a4:2 a4 b4 c5:2 d5 c5 | b4 a4 g#4 a4 *f4:4 |
           >d5:2 d5 e5 f5:2 e5 d5 | c5:2 b4 a4 *e5:4 | f5 e5 d5 c5 b4 a4 g#4 b4 | >a4:3 e4 g#4 b4 d5 e5`,
        deep: `>a3:2 a3 b3 c4:2 b3 a3 | e3:2 e3 g#3 a3:4 | >a3:2 a3 b3 c4:2 d4 c4 | b3 a3 g#3 a3 f3:4 |
           >d4:2 d4 e4 f4:2 e4 d4 | c4:2 b3 a3 e4:4 | f4 e4 d4 c4 b3 a3 g#3 b3 | >a3:3 e3 g#3 b3 d4 e4`,
        combo: { comp: '8.....6.8.......', low: 64, high: 80, count: 3, len: 0.4 },
        chug: `a2 a2 a2 a2 a2 a2 a2 a2 | a2 a2 a2 a2 a2 a2 a2 a2 | a2 a2 a2 a2 a2 a2 a2 a2 | f2 f2 f2 f2 f2 f2 f2 f2 |
           d3 d3 d3 d3 d3 d3 d3 d3 | a2 a2 a2 a2 a2 a2 a2 a2 | e2 e2 e2 e2 e2 e2 g#2 b2 | a2 a2 a2 a2 e2 e2 g#2 b2`,
        bass: `a1 a1 a1 a1 e2 e2 e2 e2 | a1 a1 a1 a1 e2 e2 c2 e2 | a1 a1 a1 a1 e2 e2 e2 e2 | f1 f1 f1 f1 c2 c2 a1 f1 |
           d2 d2 d2 d2 a1 a1 a1 a1 | a1 a1 a1 a1 c2 c2 b1 a1 | e1 e1 e1 e1 g#1 g#1 b1 b1 | a1 a1 e1 e1 e1 e1 g#1 b1`,
        drums: 'fast fast fast fillA fast fast fast fillB',
      },
    },
    lastChorus: {
      chords: 'C | G | Am | Em | F | C | Dm | E7',
      parts: {
        twang: [
          `>e4+g4 g4 c5 e5 *g5:4 | d5 e5 d5 b4 *g4:4 | >c5 d5 e5:2 *a4:4 | g4 b4 e5 d5 *b4:4 |
           >a4 c5 f5:2 *c5:4 | g4:2 c5 e5 *g5:4 | a4 d5 f5:2 e5:2 d5:2 | *b4:4 *e5:4`,
          `>g5:3 e5 c5:2 e5:2 | d5:3 b4 *g4:4 | >e5:3 c5 a4:2 c5:2 | b4:3 g4 *e4:4 |
           >f5:3 c5 a4:2 c5:2 | e5:3 c5 *g4:4 | f5 e5 d5 a4 *f4:4 | *g#4:2 *b4:2 *e5:4`,
        ],
        strum: {
          comp: '8..57.5.8..57.57',
          low: 50,
          high: 67,
          count: 3,
          len: 0.55,
          strum: 8,
          top: 0.8,
        },
        combo: { comp: '8---7---8---7---', low: 64, high: 80, count: 3, len: 0.9 },
        bass: `c2 c2 g1 g1 c2 c2 e2 e2 | g1 g1 d2 d2 g2 g2 d2 b1 | a1 a1 e2 e2 a2 a2 e2 c2 | e1 e1 b1 b1 e2 e2 b1 g1 |
           f1 f1 c2 c2 f2 f2 c2 a1 | c2 c2 g1 g1 e2 e2 c2 c2 | d2 d2 a1 a1 f2 f2 d2 d2 | e1 e1 g#1 g#1 b1 b1 d2 d2`,
        drums: 'fast fast fast surf fast fast fast fillB',
      },
    },
    win: {
      chords: 'F G | Am | F G | A | A | A6',
      slow: 0.9,
      parts: {
        twang:
          'a4 c5 f5:2 b4 d5 g5:2 | *>a5:6 e5 c5 | a4 c5 f5:2 b4 d5 g5:2 | >c#5+e5:3 c#5+e5:3 c#5+e5:2 | *>e5+a5:6 _:2 | /~c#5+e5+a5:8',
        deep: 'f3:4 g3:4 | a3:8 | f3:4 g3:4 | a2:3 a2:3 a2:2 | a2:8 | _:8',
        combo:
          'a4+c5:4 b4+d5:4 | c5+e5:8 | a4+c5:4 b4+d5:4 | c#5+e5:3 c#5+e5:3 c#5+e5:2 | a4+c#5+e5:6 _:2 | _:8',
        bass: 'f1 f1 f1 f1 g1 g1 g1 g1 | a1 a1 e2 e2 a1 a1 g1 g#1 | f1 f1 f1 f1 g1 g1 g1 g1 | a1:3 a1:3 a1:2 | a1:8 | _:8',
        drums: 'fast fast fast shots surge crashOne',
      },
    },
    podium: {
      chords: 'Dm | E7 | F G | Am | Am9',
      slow: 0.82,
      parts: {
        twang: 'f4:3 a4 d5:4 | b4:3 g#4 e4:4 | a4 c5 f4:2 b4 d5 g4:2 | ~a4:8 | _:4 /~e4+b4:4',
        strum: {
          comp: '7..56.5.7..56.56|7..56.5.7..56.56|7..56.5.7..56...|7...............|................',
          low: 50,
          high: 67,
          count: 3,
          len: 0.8,
          strum: 12,
        },
        bass: 'd2 d2 a1 a1 d2 d2 a1 f1 | e1 e1 b1 b1 g#1 g#1 e1 e1 | f1 f1 a1 a1 g1 g1 b1 b1 | a1:8 | _:8',
        drums: 'surf surf fillA crashOne none',
      },
    },
    lost: {
      chords: 'Dm | Am | Bb | E7 | Am',
      slow: 0.6,
      parts: {
        deep: 'f3:3 e3 d3:4 | c3:3 b2 a2:4 | bb2:4 d3:4 | %~e3:8 | _:4 a2:4',
        stab: 'f4+a4:2 _:6 | e4+a4:2 _:6 | f4+bb4:2 _:6 | e4+g#4:2 _:6 | _:8',
        bass: 'd2:3 d2 a1:4 | a1:3 a1 e1:4 | bb1:4 f1:4 | e1:8 | _:4 a1:4',
        drums: 'half half slow none none',
      },
    },
    // Evening on the beach: the same tune on one clean guitar, a shaker, the bass a long way off.
    calmChorus: {
      pace: 0.56,
      chords: 'Cmaj7 | G6 | Am7 | Em7 | Fmaj7 | C | Dm7 | E7',
      parts: {
        twang: [
          `(~e4:3 (g4 (/~c5:4 | (d5:3 (b4 (~g4:4 | (c5:3 (b4 (a4:2 (e4:2 | (g4:3 (a4 (~b4:4 |
           (a4:3 (g4 (f4:2 (a4:2 | (g4:3 (e4 (/~c5:4 | (f4 (a4 (d5:2 (c5:2 (a4:2 | (~g#4:4 (~e4:4`,
          `_:2 (e4 (g4 (~c5:4 | _:2 (d5 (b4 (~g4:4 | _:2 (a4 (c5 (~e4:4 | (~b4:6 _:2 |
           _:2 (a4 (c5 (f4:4 | (e4:2 (g4:2 (/~c5:4 | (d5:3 (c5 (a4:4 | (\\~g#4:6 _:2`,
        ],
        deep: `(c3:3 (g3 (e3:4 | (g2:3 (d3 (b3:4 | (a2:3 (e3 (c4:4 | (e2:3 (b2 (g3:4 | (f2:3 (c3 (a3:4 | (c3:3 (g3 (e3:4 | (d3:3 (a3 (f3:4 | (e2:3 (b2 (g#3:4`,
        bass: `(c2:6 (g1:2 | (g1:6 (d2:2 | (a1:6 (e1:2 | (e1:6 (b1:2 | (f1:6 (c2:2 | (c2:6 (b1:2 | (d2:6 (a1:2 | (e1:8`,
        drums: 'sandy',
      },
    },
    calmRiff: {
      pace: 0.56,
      chords: 'Am | Am7 | Am | Fmaj7 | Dm7 | Am | E7 | Am',
      parts: {
        twang: [
          `(a3:2 (a3 (b3 (c4:2 (b3 (a3 | (e3:2 (e3 (g#3 (~a3:4 | (a3:2 (a3 (b3 (c4:2 (d4 (c4 | (b3 (a3 (g#3 (a3 (~f3:4 |
           (d4:2 (d4 (e4 (f4:2 (e4 (d4 | (c4:2 (b3 (a3 (~e4:4 | (f4 (e4 (d4 (c4 (b3 (a3 (g#3 (b3 | (~a3:6 _:2`,
        ],
        stab: '_:8 | _:4 (e4+a4:4 | _:8 | _:4 (e4+a4:4 | _:8 | _:4 (c4+e4:4 | _:8 | _:4 (c4+e4:4',
        bass: `(a1:6 (e1:2 | (a1:6 (g1:2 | (a1:6 (e1:2 | (f1:6 (c2:2 | (d2:6 (a1:2 | (a1:6 (e1:2 | (e1:4 (g#1:4 | (a1:6 _:2`,
        drums: 'sandy',
      },
    },
  },
  forms: {
    calm: ['calmChorus', 'calmRiff', 'calmChorus'],
    grid: ['grid'],
    road: [
      'riff',
      'riff',
      'swell',
      'chorus',
      'riff',
      'chorus',
      'wipe',
      'under',
      'swell',
      'riff',
      'chorus',
      'under',
      'swell',
      'chorus',
      'riff',
      'chorus',
      'wipe',
    ],
    last: ['rise', 'lastRiff', 'lastChorus', 'lastRiff', 'lastChorus'],
    win: ['win'],
    podium: ['podium'],
    lost: ['lost'],
  },
}
