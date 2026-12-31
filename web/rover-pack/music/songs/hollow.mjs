// Fern Hollow. No drums: a banjo that rolls in threes over four, a mandolin that sings, a double
// bass, a boot on a plank. A reel in the Dorian mode, two parts of eight bars like a dance tune:
// the first stays low and keeps coming home (e g a b a g, e g b d e), the second starts at the top.
export const hollow = {
  id: 'hollow',
  name: 'Mud on the Boots',
  bpm: 224,
  trim: -0.9,
  beats: 4,
  swing: 0.52,
  lift: 2,
  rush: 1.04,
  land: ['boot', 'slap'],
  room: { kind: 'barn', seconds: 0.75, size: 1.5, bright: 5200 },
  // mix: mando=-7 banjo=-8.5 roll=-11.5 chuck=-13.5 folk=-12 harp=-13 bass=-7 boot=-10 slap=-16 spoon=-21 brush=-20 snare=-15 crash=-22
  players: {
    mando: {
      voice: 'mandolin',
      touch: [0.5, 0.85],
      gain: -8.5,
      pan: 0.2,
      room: 0.16,
      part: 'lead',
      late: 2,
      loose: 5,
    },
    banjo: { voice: 'banjo', gain: -10, pan: -0.15, room: 0.14, part: 'lead', loose: 4 },
    roll: { voice: 'banjo', gain: -11.5, pan: -0.32, room: 0.12, part: 'comp', loose: 4 },
    chuck: {
      voice: 'mandolin',
      gain: -14,
      pan: 0.42,
      room: 0.12,
      part: 'comp',
      life: 0.2,
      every: 3,
      sound: { ring: 0.13 },
      late: 2,
      loose: 4,
    },
    folk: { voice: 'folk', gain: -15, pan: 0.12, room: 0.12, part: 'comp', every: 3, loose: 5 },
    harp: {
      voice: 'reed',
      gain: -13.5,
      pan: -0.45,
      room: 0.25,
      part: 'spark',
      every: 3,
      late: 6,
      loose: 7,
    },
    bass: { voice: 'upright', gain: -7.5, room: 0.05, part: 'bass', late: 3, loose: 4 },
    boot: {
      voice: 'kick',
      drum: 1,
      gain: -9,
      room: 0.14,
      part: 'beat',
      loose: 4,
      sound: { f: 66, ring: 0.2, click: 850 },
    },
    slap: { voice: 'clap', drum: 1, gain: -11, pan: 0.3, room: 0.2, part: 'beat', loose: 8 },
    spoon: {
      voice: 'wood',
      m: 85,
      drum: 1,
      gain: -14,
      pan: 0.5,
      room: 0.12,
      part: 'top',
      loose: 6,
    },
    brush: { voice: 'brush', drum: 1, gain: -15, pan: -0.1, room: 0.1, part: 'top', loose: 5 },
    snare: { voice: 'snare', drum: 1, gain: -7.5, room: 0.14, part: 'beat', loose: 5 },
    crash: { voice: 'crash', drum: 1, gain: -18, pan: -0.3, room: 0.1, part: 'beat', loose: 4 },
  },
  drums: {
    boot: { boot: '8.......7.......' },
    both: { boot: '8.......7.......', slap: '....7.......7...' },
    dance: {
      boot: '8.......7.......',
      slap: '....7.......7...',
      spoon: '..5...5...5.5.5.|..5...5...5...5.',
      brush: '4...7...4...7.4.',
    },
    train: {
      boot: '8...5...8...5...',
      brush: '5.4.8.4.5.4.8.4.|5.4.8.4.5.4.8.65',
      snare: '....5.......5...',
      spoon: '..5...5...5.5.5.',
    },
    stampA: { boot: '8...8...8.......', slap: '............8...' },
    stampB: { boot: '8..8..8...8.8...', slap: '............8.8.', spoon: '4.4.4.4.4.4.4.4.' },
    still: { boot: '7...............' },
    none: { boot: '................' },
    call: { slap: '....6.......6...' },
    call2: { slap: '....6.......6.6.', boot: '8.......8.......' },
    race: {
      boot: '8...7...8...7...',
      snare: '4.4.8.4.4.4.8.4.|4.4.8.4.4.4.8.67',
      slap: '....7.......7...',
      spoon: '5.5.5.5.5.5.5.5.',
    },
    pull: { snare: '4.4.4.5.5.6.7.8.', boot: '8...8...8...8...' },
    end: { boot: '9.......9...9...', slap: '9.......9...9...', snare: '8.......8...8...' },
    endB: { boot: '9...............', slap: '9...............', crash: '6...............' },
    tap: { spoon: '..3...3...3...3.|..3...3...3.2.3.' },
  },
  sections: {
    grid: {
      chords: 'Em | Em | Em | Em | D | D | Em | B7',
      parts: {
        roll: {
          roll: '........|........|0.2.1.2.|021d021d|021d021d|021d021d|021d021d|021d02..',
          low: 55,
          high: 72,
          count: 3,
          drone: 71,
        },
        bass: '_:8 | _:8 | _:8 | _:8 | d2:4 a1:4 | d2:4 a1:4 | e1:4 b1:4 | b1:2 _:2 b1 c#2 d#2 b1',
        mando: '_:8 | _:8 | _:8 | _:8 | _:8 | _:8 | _:8 | _:4 b3 c#4 d#4 f#4',
        drums: 'call call call call2 call2 call2 call2 stampA',
      },
    },
    first: {
      chords: 'Em | Em | D | D | Em | G | D | Em',
      parts: {
        mando: [
          `>e4:2 g4 a4 b4:2 a4 g4 | e4 g4 b4 d5 e5:2 d5 b4 | >a4:2 f#4 a4 d5:2 a4 f#4 | a4 b4 a4 f#4 d4:2 e4 f#4 |
           >e4:2 g4 a4 b4:2 a4 g4 | b4 d5 e5 g5 e5:2 d5 b4 | a4 b4 d5 b4 a4 f#4 d4 f#4 | >e4:2 e4 d4 e4:4`,
          `>e4 e4 g4 a4 b4 b4 a4 g4 | e4 g4 b4 d5 e5 g5 d5 b4 | >a4 a4 f#4 a4 d5 e5 d5 a4 | b4 a4 g4 f#4 d4 f#4 e4 d4 |
           >e4 f#4 g4 a4 b4 d5 a4 g4 | b4 d5 e5 g5 e5 g5 d5 b4 | a4 d5 b4 a4 f#4 a4 d4 f#4 | >e4:2 e4 d4 e4:4`,
          null,
        ],
        banjo: [
          null,
          null,
          `>e4 b3 g4 >a4 b3 b4 >a4 g4 | e4 g4 b4 >d5 g4 e5 >d5 b4 | >a4 d4 f#4 >a4 d4 d5 >a4 f#4 | a4 b4 a4 >f#4 a3 d4 >e4 f#4 |
           >e4 b3 g4 >a4 b3 b4 >a4 g4 | b4 d5 e5 >g5 b4 e5 >d5 b4 | a4 b4 d5 >b4 f#4 a4 >d4 f#4 | >e4 b3 e4 d4 e4:4`,
        ],
        roll: [
          { roll: '021d021d|012d102d', low: 52, high: 69, count: 3, drone: 71 },
          { roll: '012d012d|021d102d', low: 52, high: 69, count: 3, drone: 71 },
          null,
        ],
        chuck: { comp: '....7.......7...', low: 62, high: 79, count: 3, len: 0.2, strum: 5 },
        folk: [null, { comp: '....5..45...5..4', low: 50, high: 67, count: 3, len: 0.8, strum: 9 }],
        bass: [
          `e1:4 b1:4 | e1:4 b1:4 | d2:4 a1:4 | d2:4 a1:2 f#1:2 | e1:4 b1:4 | g1:4 d2:4 | d2:4 a1:4 | e1:4 b1:2 g1:2`,
          `e1:4 b1:4 | e1:4 g1:2 b1:2 | d2:4 a1:4 | d2:2 a1:2 a1:2 f#1:2 | e1:4 b1:4 | g1:4 b1:4 | a1:4 d2:4 | e2:2 b1:2 e1:4`,
        ],
        drums: [
          'both both both both both both both dance',
          'dance',
          'train dance train dance train dance train stampA',
          'dance dance dance stampA dance dance dance stampB',
        ],
      },
    },
    second: {
      chords: 'Em | G | A | D | Em | G | D | Em',
      parts: {
        mando: [
          `>e5:2 g5 e5 d5 b4 d5 e5 | g5:2 e5 d5 b4:2 g4 b4 | >c#5:2 e5 c#5 a4:2 b4 c#5 | d5 e5 d5 b4 a4:2 f#4 a4 |
           >e5:2 g5 e5 d5 b4 d5 e5 | g5 a5 b5 g5 e5:2 d5 b4 | a4 b4 d5 b4 a4 f#4 d4 f#4 | >e4:2 e4 d4 e4:4`,
          `>e5 e5 g5 e5 d5 b4 d5 e5 | g5 f#5 e5 d5 b4 d5 g4 b4 | >c#5 c#5 e5 c#5 a4 c#5 b4 c#5 | d5 f#5 e5 d5 a4 b4 f#4 a4 |
           >e5 f#5 g5 e5 d5 b4 d5 e5 | g5 a5 b5 g5 e5 g5 d5 b4 | a4 d5 f#5 d5 a4 f#4 d4 f#4 | >e4:2 e4 d4 e4:4`,
          `*>e5:2 g5 e5 *d5:2 b4 e5 | *g5:2 e5 d5 *b4:4 | *>c#5:2 e5 c#5 *a5:2 e5 c#5 | *d5:2 a5 f#5 *d5:4 |
           *>e5:2 g5 e5 *d5:2 b4 e5 | g5 b5 a5 g5 *e5:2 d5 b4 | a4 f#4 a4 d5 f#5 d5 a4 f#4 | >e4:2 e4 d4 e4:4`,
        ],
        roll: [
          { roll: '021d021d|012d102d', low: 55, high: 72, count: 3, drone: 71 },
          { roll: '201d201d|012d012d', low: 55, high: 72, count: 3, drone: 71 },
          { roll: '0121d121|012d102d', low: 55, high: 72, count: 3, drone: 71 },
          { roll: '210d210d|201d012d', low: 55, high: 72, count: 3, drone: 71 },
        ],
        chuck: { comp: '....8.......8...', low: 62, high: 79, count: 3, len: 0.2, strum: 5 },
        folk: {
          comp: '....6..56...6..5|....6...6...6..5',
          low: 50,
          high: 67,
          count: 3,
          len: 0.8,
          strum: 9,
        },
        bass: [
          `e1:4 b1:4 | g1:4 d2:4 | a1:4 e2:4 | d2:4 a1:2 f#1:2 | e1:4 b1:4 | g1:4 b1:4 | d2:4 a1:4 | e1:4 b1:2 b1:2`,
          `e2:2 d2:2 b1:4 | g1:2 b1:2 d2:4 | a1:2 c#2:2 e2:4 | d2:2 a1:2 f#1:4 | e1:4 g1:2 b1:2 | g1:4 d2:4 | d2:2 c#2:2 a1:2 f#1:2 | e1:4 e1:4`,
        ],
        drums: [
          'dance dance dance dance dance dance dance stampB',
          'train train train train train train train stampB',
        ],
      },
    },
    // The clearing. The mandolin trembles, the banjo drips, the chords look up for once.
    clearing: {
      chords: 'C | C | G | G | Am | Am | B7 | B7',
      parts: {
        mando: [
          '*g5:6 *e5:2 | *c5:4 *e5:4 | *d5:6 *b4:2 | *g4:8 | *c5:4 *e5:4 | *a5:4 *g5:4 | *f#5:4 *d#5:4 | *b4:4 b4 c#5 d#5 f#5',
          '*e5:4 *g5:4 | *c6:6 *g5:2 | *b5:4 *d5:4 | *g5:8 | *e5:4 *c5:4 | *a4:4 *c5:4 | *d#5:4 *f#5:4 | *b5:4 a5 f#5 d#5 b4',
          '*c5:4 *g5:4 | e5 g5 c6 g5 *e5:4 | *b4:4 *g5:4 | b4 d5 g5 d5 *b4:4 | *a4:4 *e5:4 | c5 e5 a5 e5 *c5:4 | *d#5:4 *a5:4 | *f#5:4 b4 c#5 d#5 f#5',
        ],
        harp: { comp: '....4-......4-..|....4-......4...', low: 60, high: 76, count: 3, len: 0.5 },
        roll: { roll: '0.2.1.2.|0.1.2.1.', low: 55, high: 72, count: 3, drone: 71 },
        folk: { comp: '6.......5.......', low: 48, high: 65, count: 3, len: 1.9, strum: 16 },
        bass: [
          `c2:6 g1:2 | c2:4 b1:2 a1:2 | g1:6 d2:2 | g1:4 b1:4 | a1:6 e1:2 | a1:4 c2:4 | b1:6 f#1:2 | b1:2 b1:2 b1:2 b1:2`,
          `c2:4 e2:2 g1:2 | c2:4 g1:4 | g1:4 b1:2 d2:2 | g1:6 b1:2 | a1:4 c2:2 e2:2 | a1:4 e1:4 | b1:4 d#2:4 | f#2:2 d#2:2 b1:4`,
        ],
        drums: 'still still still still boot boot both stampB',
      },
    },
    // Bass and boots alone, then the harmonica answers like a far train.
    boots: {
      chords: 'Em | Em | Em | Em | G | G | A | B7',
      parts: {
        bass: `e1:2 e1 g1 b1:2 a1 g1 | e1 g1 b1 d2 e2:2 d2 b1 | e1:2 e1 g1 b1:2 a1 g1 | e2 d2 b1 a1 g1 f#1 e1:2 |
           g1:2 g1 b1 d2:2 b1 g1 | g1 b1 d2 e2 g2:2 e2 d2 | a1:2 a1 c#2 e2:2 c#2 a1 | b1 b1 c#2 c#2 d#2 d#2 f#2 b1`,
        harp: '_:8 | _:8 | _:4 /g4+b4:2 _:2 | _:4 g4+b4:3 _ | _:4 /b4+d5:2 _:2 | _:4 b4+d5:3 _ | _:4 /c#5+e5:3 _ | /d#5+f#5:7 _',
        chuck: {
          comp: '................|................|................|................|....6.......6...|....6.......6...|....7.......7...|....7...7...7...',
          low: 62,
          high: 79,
          count: 3,
          len: 0.2,
          strum: 5,
        },
        drums: 'call2 call2 call2 stampB dance dance dance stampB',
      },
    },
    banjoBreak: {
      chords: 'Em | G | A | D | C | G | D B7 | Em',
      parts: {
        banjo: [
          `>e5 g4 b4 >e5 g4 b4 >d5 b4 | >b4 g4 d5 >b4 g4 d5 >b4 g4 | >c#5 a4 e5 >c#5 a4 e5 >c#5 a4 | >d5 a4 f#4 >d5 a4 f#4 >a4 f#4 |
           >e5 c5 g4 >e5 c5 g4 >e5 c5 | >d5 b4 g4 >d5 b4 g4 >b4 d5 | >a4 f#4 d4 a4 >b4 f#4 d#4 b4 | >e4 g4 b4 g4 e4:4`,
          `>g4 b4 e5 >g5 b4 e5 >g5 e5 | >d5 g4 b4 >d5 g4 b4 >e5 d5 | >e5 a4 c#5 >e5 a4 c#5 >a5 e5 | >f#5 a4 d5 >f#5 a4 d5 >a4 d5 |
           >g5 c5 e5 >g5 c5 e5 >g5 e5 | >b5 d5 g5 >b5 d5 g5 >d5 b4 | >a4 d5 f#5 d5 >b4 d#5 f#5 a5 | >g5 e5 b4 g4 e4:4`,
          `>e4 g4 b4 >e4 g4 b4 >d4 b4 | >g4 b4 d5 >g4 b4 d5 >e5 d5 | _:8 | _:8 | >c4 e4 g4 >c4 e4 g4 >c5 g4 |
           >b4 g4 d4 >b4 g4 d4 >b3 g4 | _:8 | >e4 g4 b4 g4 e4:4`,
        ],
        mando: [
          null,
          null,
          `_:8 | _:8 | >c#5:2 e5 c#5 a5:2 e5 c#5 | d5 f#5 a5 f#5 d5:2 a4 f#4 | _:8 | _:8 |
           >a5 f#5 d5 a4 b4 d#5 f#5 b5 | >g5 e5 b4 g4 e4:4`,
        ],
        folk: { comp: '....6..56...6..5', low: 50, high: 67, count: 3, len: 0.8, strum: 9 },
        chuck: { comp: '....7.......7...', low: 62, high: 79, count: 3, len: 0.2, strum: 5 },
        bass: [
          `e1:4 b1:4 | g1:4 d2:4 | a1:4 e1:4 | d2:4 a1:4 | c2:4 g1:4 | g1:4 b1:4 | d2:4 b1:4 | e1:4 b1:4`,
          `e1:4 g1:2 b1:2 | g1:4 b1:4 | a1:2 c#2:2 e2:4 | d2:4 f#1:2 a1:2 | c2:4 e2:2 g1:2 | g1:4 d2:4 | d2:4 b1:2 d#2:2 | e2:2 b1:2 e1:4`,
        ],
        drums: 'train train train train train train train dance',
      },
    },
    rise: {
      chords: 'Bm7 | Bm7 | B7 | B7',
      parts: {
        mando: '*b4:8 | *d5:8 | *d#5:8 | *f#5:4 b4 d#5 f#5 a5',
        banjo:
          'b3 d4 f#4 b3 d4 f#4 b3 d4 | b3 d4 f#4 b3 d4 f#4 a4 f#4 | b3 d#4 f#4 b3 d#4 f#4 a4 f#4 | a4 f#4 a4 b4 d#5 f#5 a5 b5',
        bass: 'b1:4 b1:4 | b1:4 b1:4 | b1:2 b1:2 b1:2 b1:2 | b1 b1 b1 b1 b1 b1 c#2 d#2',
        drums: 'both both pull pull',
      },
    },
    lastFirst: {
      chords: 'Em | Em | D | D | Em | G | D | Em',
      parts: {
        mando: `>e5 e5 g5 a5 b5 b5 a5 g5 | e5 g5 b5 g5 e5 g5 d5 b4 | >a4 d5 f#5 a5 d5 f#5 a4 d5 | b4 d5 a4 d5 f#4 a4 e4 f#4 |
           >e5 e5 g5 a5 b5 b5 a5 g5 | b5 g5 e5 g5 b5:2 g5 d5 | a5 f#5 d5 f#5 a4 d5 f#4 a4 | >e4:2 e5 d5 e5:4`,
        banjo: `>e4 b3 g4 >a4 b3 b4 >a4 g4 | e4 g4 b4 >d5 g4 e5 >d5 b4 | >a4 d4 f#4 >a4 d4 d5 >a4 f#4 | a4 b4 a4 >f#4 a3 d4 >e4 f#4 |
           >e4 b3 g4 >a4 b3 b4 >a4 g4 | b4 d5 e5 >g5 b4 e5 >d5 b4 | a4 b4 d5 >b4 f#4 a4 >d4 f#4 | >e4 b3 e4 d4 e4:4`,
        chuck: { comp: '..7...8...7...8.', low: 62, high: 79, count: 3, len: 0.18, strum: 4 },
        folk: { comp: '7...6..67...6.66', low: 50, high: 67, count: 3, len: 0.7, strum: 8 },
        harp: { comp: '..6...6...6...6.', low: 64, high: 80, count: 2, len: 0.3 },
        bass: `e1:2 e2:2 b1:2 e2:2 | e1:2 e2:2 b1:2 g1:2 | d2:2 a1:2 f#1:2 a1:2 | d2:2 c#2:2 a1:2 f#1:2 | e1:2 e2:2 b1:2 e2:2 | g1:2 g2:2 d2:2 b1:2 | d2:2 a1:2 f#1:2 a1:2 | e1:2 b1:2 e2:2 b1:2`,
        drums: 'race race race race race race race stampB',
      },
    },
    lastSecond: {
      chords: 'Em | G | A | D | C | G | D B7 | Em',
      parts: {
        mando: [
          `>e5:2 g5 e5 b5 g5 e5 g5 | b5 g5 d5 g5 b4 d5 g4 b4 | >c#5:2 e5 a5 e5 c#5 b4 c#5 | d5 f#5 a5 f#5 d5 a4 f#4 a4 |
           >e5:2 g5 e5 c6 g5 e5 g5 | b5 a5 g5 d5 b4 d5 g5 b5 | a5 f#5 d5 a4 b4 d#5 f#5 a5 | >g5 e5 b4 g4 e5:4`,
          `*>e5:4 *g5:4 | *b5:4 *d5:4 | *>c#5:4 *e5:4 | *d5:4 *a5:4 | *>g5:4 *e5:4 | *d5:4 *b5:4 | a5 f#5 d5 a4 b4 d#5 f#5 a5 | >g5 e5 b4 g4 e5:4`,
        ],
        banjo: [
          `>e4 b4 g4 >e4 b4 g4 >e4 g4 | >d4 b4 g4 >d4 b4 g4 >b3 g4 | >c#4 a4 e4 >c#4 a4 e4 >c#4 e4 | >d4 a4 f#4 >d4 a4 f#4 >a3 f#4 |
           >c4 g4 e4 >c4 g4 e4 >c4 e4 | >d4 b4 g4 >d4 b4 g4 >b3 g4 | >d4 a4 f#4 a4 >d#4 b4 f#4 b4 | >e4 g4 b4 g4 e4:4`,
          `>e5 g4 b4 >e5 g4 b4 >d5 b4 | >b4 g4 d5 >b4 g4 d5 >b4 g4 | >c#5 a4 e5 >c#5 a4 e5 >c#5 a4 | >d5 a4 f#4 >d5 a4 f#4 >a4 f#4 |
           >e5 c5 g4 >e5 c5 g4 >e5 c5 | >d5 b4 g4 >d5 b4 g4 >b4 d5 | >a4 f#4 d4 a4 >b4 f#4 d#4 b4 | >e4 g4 b4 g4 e4:4`,
        ],
        chuck: { comp: '..7...8...7...8.', low: 62, high: 79, count: 3, len: 0.18, strum: 4 },
        folk: { comp: '7...6..67...6.66', low: 50, high: 67, count: 3, len: 0.7, strum: 8 },
        harp: { comp: '6-------6-------', low: 64, high: 80, count: 2, len: 1.9 },
        bass: `e1:2 b1:2 e2:2 b1:2 | g1:2 d2:2 b1:2 d2:2 | a1:2 e2:2 c#2:2 e2:2 | d2:2 a1:2 f#1:2 a1:2 | c2:2 g1:2 e1:2 g1:2 | g1:2 b1:2 d2:2 b1:2 | d2:2 a1:2 b1:2 d#2:2 | e2:2 b1:2 e1:2 b1:2`,
        drums: 'race race race race race race race stampB',
      },
    },
    win: {
      chords: 'C | G | D | B7 | Em | A | E | E | E',
      slow: 0.88,
      parts: {
        mando: `>g5 e5 c5 e5 g5 a5 g5 e5 | d5 g5 b5 g5 d5 b4 d5 g5 | a5 f#5 d5 f#5 a5 b5 a5 f#5 | *b5:4 a5 f#5 d#5 b4 |
           >e5:2 g5 a5 b5:2 a5 g5 | e5 g5 b5 c#6 a5:2 e5 c#5 | >e4+g#4+b4:4 >e4+g#4+b4:2 >e4+b4+e5:2 | -:8 | _:8`,
        banjo: `>e4 c4 g4 >e4 c4 g4 >e4 c4 | >d4 b4 g4 >d4 b4 g4 >d4 b4 | >d4 a4 f#4 >d4 a4 f#4 >d4 a4 | b3 d#4 f#4 a4 b4 a4 f#4 d#4 |
           >e4 b3 g4 >a4 b3 b4 >a4 g4 | a4 e4 c#4 a3 c#4 e4 a4 c#5 | >b4:4 >b4:2 >e5:2 | -:8 | _:8`,
        folk: {
          comp: '7...6..67...6.66|7...6..67...6.66|7...6..67...6.66|7...6..67...6.66|7...6..67...6.66|7...6..67...6.66|9.......9...9...|................|................',
          low: 52,
          high: 69,
          count: 3,
          len: 0.9,
          strum: 9,
        },
        bass: `c2:2 g1:2 c2:2 e2:2 | g1:2 d2:2 b1:2 g1:2 | d2:2 a1:2 f#1:2 a1:2 | b1:2 d#2:2 f#2:2 b1:2 | e1:2 b1:2 e2:2 b1:2 | a1:2 c#2:2 e2:2 a1:2 | e1:4 e1:2 e1:2 | -:8 | _:8`,
        drums: 'race race race pull race race end none none',
      },
    },
    podium: {
      chords: 'Em | G | D | Em | Em',
      slow: 0.84,
      parts: {
        mando:
          '>e5:2 g5 e5 d5 b4 d5 e5 | g5 e5 d5 b4 g4:2 a4 b4 | a4:3 f#4 d4:2 f#4:2 | *e4:6 _:2 | _:4 e4+b4:4',
        roll: {
          roll: '021d021d|021d021d|021d021d|021d....|........',
          low: 55,
          high: 72,
          count: 3,
          drone: 71,
        },
        folk: {
          comp: '....6..56...6..5|....6..56...6..5|....6...6.......|6...............|................',
          low: 50,
          high: 67,
          count: 3,
          len: 1.5,
          strum: 14,
        },
        bass: 'e1:4 b1:4 | g1:4 d2:4 | d2:4 a1:4 | e1:8 | _:4 e1:4',
        drums: 'both both both still none',
      },
    },
    lost: {
      chords: 'Em | D | C | B7 | Em | Em',
      slow: 0.5,
      parts: {
        harp: '/g4+b4:6 _:2 | /f#4+a4:6 _:2 | /e4+g4:6 _:2 | %/d#4+f#4:7 _ | _:8 | _:8',
        banjo:
          '>e4:2 _ g4 b3:2 _:2 | d4:2 _ f#4 a3:2 _:2 | c4:2 _ e4 g3:2 _:2 | b3 _ d#4 _ f#4 _ a4 _ | e4:4 _:4 | _:8',
        bass: 'e1:8 | d2:8 | c2:8 | b1:8 | e1:4 _:4 | _:8',
        drums: 'still still still still boot none',
      },
    },
    // Rain on ferns: guitar, bass, the same reel at walking speed.
    calmFirst: {
      pace: 0.42,
      chords: 'Em | Em | D | D | Em | G | D | Em',
      parts: {
        mando: [
          `(e4:2 (g4 (a4 (b4:2 (a4 (g4 | (e4 (g4 (b4 (d5 (~e5:4 | (a4:2 (f#4 (a4 (d5:2 (a4 (f#4 | (a4 (b4 (a4 (f#4 (~d4:4 |
           (e4:2 (g4 (a4 (b4:2 (a4 (g4 | (b4 (d5 (e5 (g5 (~e5:4 | (a4 (b4 (d5 (b4 (a4 (f#4 (d4 (f#4 | (~e4:6 _:2`,
          null,
        ],
        banjo: [
          null,
          `(e4:2 (g4 (a4 (b4:4 | (e4 (g4 (b4 (d5 (e5:4 | (a4:2 (f#4 (a4 (d5:4 | (b4 (a4 (f#4 (e4 (d4:4 | (e4:2 (g4 (a4 (b4:4 | (d5 (b4 (g4 (b4 (d5:4 | (a4 (f#4 (d4 (f#4 (a4:2 (f#4:2 | (e4:6 _:2`,
        ],
        folk: { roll: '02120212|01210212', low: 52, high: 69, count: 3, v: 0.7, len: 1.1 },
        bass: `(e1:6 (b1:2 | (e1:8 | (d2:6 (a1:2 | (d2:8 | (e1:6 (b1:2 | (g1:8 | (d2:4 (a1:4 | (e1:8`,
        drums: 'tap',
      },
    },
    calmClearing: {
      pace: 0.42,
      chords: 'Cmaj7 | Cmaj7 | G | G | Am7 | Am7 | B7 | B7',
      parts: {
        harp: [
          '(~g4:6 (e4:2 | (~c4:4 (~e4:4 | (~d4:6 (b3:2 | (~g4:7 _ | (~c5:4 (~e4:4 | (~a4:4 (~g4:4 | (~f#4:4 (~d#4:4 | (~b3:7 _',
        ],
        folk: { roll: '02120212|01210212', low: 50, high: 67, count: 3, v: 0.7, len: 1.1 },
        bass: `(c2:6 (g1:2 | (c2:8 | (g1:6 (d2:2 | (g1:8 | (a1:6 (e1:2 | (a1:8 | (b1:6 (f#1:2 | (b1:8`,
        drums: 'tap',
      },
    },
  },
  forms: {
    calm: ['calmFirst', 'calmClearing', 'calmFirst'],
    grid: ['grid'],
    road: [
      'first',
      'first',
      'second',
      'second',
      'clearing',
      'first',
      'banjoBreak',
      'second',
      'boots',
      'first',
      'first',
      'second',
      'clearing',
      'banjoBreak',
      'first',
      'second',
      'boots',
      'banjoBreak',
      'second',
      'first',
      'second',
      'clearing',
    ],
    last: ['rise', 'lastFirst', 'lastSecond', 'lastFirst', 'lastSecond'],
    win: ['win'],
    podium: ['podium'],
    lost: ['lost'],
  },
}
