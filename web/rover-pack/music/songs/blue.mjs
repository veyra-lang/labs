// Blue Hour. A small jazz band on a frozen square: vibraphone, clarinet, double bass, brushes.
// Ten quavers in a bar, counted 3 + 3 + 2 + 2, and the tune walks in the same steps (c, a flat,
// b flat, c, up to f). The celesta is the ice: in the break its row of seven runs against the ten.
const row = ['c6', 'g5', 'ab5', 'eb5', 'f5', '_', 'bb5']
const ice = (from, to) =>
  Array.from({ length: to - from }, (_, b) =>
    Array.from({ length: 10 }, (_, i) => {
      const k = ((b + from) * 10 + i) % 7
      return (k === 0 ? '>' : row[k] === '_' ? '' : '(') + row[k]
    }).join(' '),
  ).join(' | ')
export const blue = {
  id: 'blue',
  name: 'Ten Steps on Ice',
  bpm: 178,
  trim: -0.2,
  beats: 5,
  lift: 2,
  land: ['kick', 'crash'],
  room: { kind: 'hall', seconds: 1.5, size: 2.2, bright: 6500 },
  // mix: vibes=-7 clar=-8.5 guitar=-15 ice=-14 bass=-7 kick=-13 snare=-15 tap=-15 stir=-20 ride=-18.5 foot=-24 rim=-19 crash=-19 tomA=-19 tomC=-18
  players: {
    vibes: {
      voice: 'vibes',
      gain: -9.5,
      pan: -0.12,
      room: 0.22,
      part: 'lead',
      late: 2,
      loose: 5,
      off: 0.09,
    },
    clar: { voice: 'clarinet', gain: -12.5, pan: 0.18, room: 0.3, part: 'lead', late: 6, loose: 6 },
    guitar: {
      voice: 'folk',
      gain: -16.5,
      pan: 0.42,
      room: 0.18,
      part: 'comp',
      every: 3,
      late: 3,
      loose: 5,
    },
    ice: {
      voice: 'celesta',
      gain: -12.5,
      pan: -0.45,
      room: 0.4,
      part: 'spark',
      every: 3,
      loose: 4,
    },
    bass: { voice: 'upright', gain: -7, room: 0.06, part: 'bass', late: 2, loose: 4 },
    kick: {
      voice: 'kick',
      drum: 1,
      gain: -10,
      room: 0.08,
      part: 'beat',
      loose: 4,
      sound: { f: 62, ring: 0.26, click: 1100 },
    },
    snare: {
      voice: 'snare',
      drum: 1,
      gain: -10.5,
      pan: 0.06,
      room: 0.16,
      part: 'beat',
      late: 3,
      loose: 4,
      sound: { f: 215 },
    },
    tap: {
      voice: 'brush',
      drum: 1,
      gain: -10,
      pan: 0.06,
      room: 0.14,
      part: 'beat',
      late: 2,
      loose: 5,
    },
    stir: {
      voice: 'brush',
      drum: 1,
      gain: -10.5,
      pan: -0.06,
      room: 0.14,
      life: 0.75,
      sound: { long: 1 },
      part: 'top',
      loose: 8,
    },
    ride: {
      voice: 'ride',
      drum: 1,
      gain: -15.5,
      pan: -0.32,
      room: 0.06,
      part: 'top',
      late: -2,
      loose: 4,
    },
    foot: { voice: 'foot', drum: 1, gain: -13, pan: 0.36, room: 0.05, part: 'top', loose: 4 },
    rim: { voice: 'rim', drum: 1, gain: -9.5, pan: 0.1, room: 0.25, part: 'beat', loose: 4 },
    crash: { voice: 'crash', drum: 1, gain: -11, pan: 0.3, room: 0.12, part: 'beat', loose: 3 },
    tomA: {
      voice: 'tom',
      m: 53,
      drum: 1,
      gain: -17.5,
      pan: 0.25,
      room: 0.16,
      part: 'beat',
      loose: 5,
    },
    tomC: {
      voice: 'tom',
      m: 41,
      drum: 1,
      gain: -19.5,
      pan: -0.28,
      room: 0.16,
      part: 'beat',
      loose: 4,
    },
  },
  drums: {
    walk: {
      kick: '7.....6...|7.....6..4',
      tap: '......7.3...2...7...|..2...7.3.....2.7..3',
      ride: '7.4.5.7.4.5.7.4.7.4.',
      foot: '....5.......5...5...',
    },
    skate: {
      kick: '7..4..7...|7....47...',
      tap: '..3...8.3.2.3...8.2.|..3...8..23.3.2.8.33',
      ride: '7.4.5.7.4.5.7.4.7.4.',
      foot: '....5.......5...5...',
    },
    turn: { kick: '7.....6...', tap: '..3...7.4.5.6.5.8788', ride: '7.4.5.7.............' },
    turnB: { kick: '7..7..7.7.', tap: '8.....8.....8.8.8787' },
    bright: {
      crash: '6.........|..........',
      kick: '8..5..8..4|8..5.48...',
      snare: '......8.3...2...8..3|..2...8..3..3...8.23',
      ride: '8.5.5.8.5.5.8.5.8.5.',
      foot: '....5.......5...5...',
    },
    roll: { kick: '8..8..8.8.', snare: '3.3.3.4.4.4.5.6.7788' },
    fill: {
      kick: '8..8..8.8.',
      snare: '8..88.8.....8...8...',
      tomA: '......8..88.........',
      tomC: '............8.888.88',
    },
    soft: { stir: '6..4..5.4.', rim: '...5......', foot: '....4.......4...4...' },
    softB: {
      stir: '6..4..5.4.',
      rim: '...5....4.',
      kick: '5.........',
      foot: '....4.......4...4...',
    },
    stirs: { stir: '6..5..6.5.' },
    tick: { rim: '6..5..6.5.' },
    tickB: { rim: '6..5..6.5.', kick: '7.....6...' },
    solo1: {
      tap: '8.4.4.8.44..8.4.7.44|8..48.4.8..4.4.48.8.',
      kick: '7.....7...',
      foot: '....6.......6...6...',
    },
    solo2: {
      snare: '8.33.38.33.38.338.33|8.8.83.33.8.8.8.8888',
      tomC: '..........8.........|............8.8.....',
      kick: '8.........|8..8......',
      foot: '....6.......6...6...',
    },
    push: { kick: '8..8..8.8.', snare: '7.....7.....7.8.8888', crash: '7.........' },
    race: {
      crash: '7.........|..........',
      kick: '8.58..8.8.|8.58..8..5',
      snare: '..3...8.3.2.3...8.33|..3...8..23.4.3.8.44',
      ride: '8.6.6.8.6.6.8.6.8.6.',
      foot: '6.6.6.6.6.',
    },
    hit: { crash: '8.........', kick: '9.........', snare: '8.........' },
    hits: { crash: '8..7..7...', kick: '9..9..9...', snare: '8..8..8...' },
    none: { kick: '..........' },
  },
  sections: {
    grid: {
      chords: 'Fm9 | Fm9 | Fm9 | C7',
      parts: {
        ice: '>c6:3 (ab5:3 (bb5:2 (c6:2 | >c6:3 (ab5:3 (bb5:2 (c6:2 | >f6:5 (eb6 (c6:4 | (bb5 (g5 (e5 (bb5 (g5 (e5 bb5 g5 c6 e6',
        bass: '_:10 | f1:3 _:7 | f1:3 c2:3 eb2:2 c2:2 | c2:3 g1:3 e1:2 c2 e2',
        drums: 'tick tick tickB turnB',
      },
    },
    first: {
      chords: 'Fm7 | Fm7 | Db6 | Eb6 | Fm7 | Ab6 | Bbm7 | C7',
      parts: {
        vibes: [
          `>c5:3 ab4:3 bb4:2 c5:2 | f5:5 eb5 c5:4 | >db5:3 c5:3 ab4:2 f4:2 | g4:6 _:4 |
           >c5:3 ab4:3 bb4:2 c5:2 | eb5:5 f5 ab5:4 | g5:3 f5:3 db5:2 bb4:2 | c5:6 e4:2 g4:2`,
          `>c5:3 ab4 c5 ab4 bb4:2 c5:2 | f5:3 g5 f5 eb5 c5:4 | >db5:3 c5 db5 c5 ab4:2 f4:2 | g4:3 bb4 eb5 g5 ~bb5:4 |
           >c5:3 ab4 c5 ab4 bb4:2 c5:2 | eb5:3 g5 eb5 f5 ab5:4 | g5 ab5 g5 f5:3 db5:2 bb4:2 | c5:3 e5 g5 bb5 c6:4`,
          `_:10 | _:6 c5+eb5:4 | _:10 | bb4+eb5:3 g4+bb4:3 _:4 | _:10 | _:6 c5+ab5:4 | _:10 | bb4+e5:3 bb4+g5:3 c5+e5:4`,
        ],
        clar: [
          null,
          null,
          `c4:3 ab3:3 bb3:2 c4:2 | ~f4:5 eb4 c4:4 | db4:3 c4:3 ab3:2 f3:2 | ~g3:6 _:4 |
           c4:3 ab3:3 bb3:2 c4:2 | ~eb4:5 f4 ab4:4 | g4:3 f4:3 db4:2 bb3:2 | ~c4:6 e4:2 g4:2`,
        ],
        ice: [
          null,
          '_:10 | _:10 | _:10 | _:6 (bb5 (eb6 (g6 _ | _:10 | _:10 | _:10 | _:10',
          '_:10 | _:10 | _:10 | _:6 (g5 (bb5 (eb6 (g6 | _:10 | _:10 | _:10 | _:6 (g5 (bb5 (c6 (e6',
        ],
        guitar: {
          comp: '6..4..5.4.|5..4..6..4',
          low: 50,
          high: 67,
          count: 3,
          skipRoot: true,
          len: 0.9,
          strum: 10,
        },
        bass: [
          `f1:3 c2:3 eb2:2 c2:2 | f1:3 c2:2 ab1 bb1:2 c2:2 | db2:3 ab1:3 f1:2 ab1:2 | eb2:3 bb1:3 g1:2 bb1:2 |
           f1:3 c2:3 eb2:2 c2:2 | ab1:3 eb2:3 c2:2 ab1:2 | bb1:3 f1:3 ab1:2 bb1:2 | c2:3 g1:3 e1:2 g1:2`,
          `f1:3 c2:2 f1 eb2:2 c2:2 | f1:3 ab1 c2 f2 eb2:2 c2:2 | db2:3 ab1:2 db2 f2:2 ab1:2 | eb2:3 bb1:2 eb2 g1:2 bb1:2 |
           f1:3 c2:2 f1 eb2:2 c2:2 | ab1:3 c2:2 eb2 c2:2 ab1:2 | bb1:3 db2:2 f2 db2:2 bb1:2 | c2:3 e2:2 c2 g1:2 e1:2`,
        ],
        drums: [
          'walk walk walk turn walk walk walk turnB',
          'skate skate skate turn skate skate skate turnB',
          'walk walk walk walk skate skate skate turn',
        ],
      },
    },
    lights: {
      chords: 'Db6 | Eb | Ab | Fm7 | Dbmaj7 | Eb | C7 | C7',
      parts: {
        vibes: [
          `>f5+ab5:3 f5:3 db5:2 f5:2 | eb5+g5:3 eb5:3 bb4:4 | >c5:3 eb5:3 ab5:2 c6:2 | c5+ab5:6 g5:2 f5:2 |
           >f5:3 ab5:3 c6:2 ab5:2 | g5+bb5:3 g5:3 eb5:4 | >e5:3 g5:3 bb5:2 c6:2 | e5+c6:6 _:4`,
          `>f5+ab5:3 f5 ab5 f5 db5:2 f5:2 | eb5+g5:3 eb5 g5 eb5 bb4:4 | >c5 eb5 ab5 c5 eb5 ab5 c6:2 eb6:2 | c5+ab5:4 c6 ab5 g5:2 f5:2 |
           >f5 ab5 c6 f5 ab5 c6 db6:2 c6:2 | g5+bb5:3 g5 bb5 g5 eb5:4 | >e5 g5 bb5 e5 g5 bb5 c6:2 bb5:2 | e5+c6:3 bb5 g5 e5 c5:4`,
          `_:3 f5+ab5:3 _:2 f5+ab5:2 | _:3 eb5+g5:3 _:2 bb5:2 | _:3 c5+eb5:3 _:2 ab5+c6:2 | _ ab5 c6 eb6 c6 ab5 f5 eb5 c5 ab4 |
           _:3 ab5+c6:3 _:2 f5+ab5:2 | _:3 g5+bb5:3 _ g5 bb5 eb6 | _:3 g5+bb5:3 _:2 e5+c6:2 | _ e5 g5 bb5 c6 e6 c6 bb5 g5 e5`,
        ],
        clar: [
          null,
          `~ab4:6 f4:4 | ~g4:6 eb4:4 | ~c5:6 ab4:4 | ~c5:5 bb4 ab4:4 | ~f4:6 ab4:4 | ~bb4:6 g4:4 | ~g4:6 bb4:4 | ~c5:10`,
          `ab4:3 f4:3 db4:2 f4:2 | g4:3 eb4:3 ~bb3:4 | c4:3 eb4:3 ab4:2 c5:2 | ~ab4:6 g4:2 f4:2 |
           f4:3 ab4:3 c5:2 ab4:2 | bb4:3 g4:3 ~eb4:4 | e4:3 g4:3 bb4:2 c5:2 | ~c5:10`,
        ],
        ice: '_:6 (f6:2 (ab6:2 | _:6 (g6:2 (bb6:2 | _:10 | _:6 (eb6:2 (c6:2 | _:6 (ab5:2 (f6:2 | _:6 (bb5:2 (eb6:2 | _:10 | _:6 (e6 (g6 (bb6 (c7',
        guitar: {
          comp: '7..6..7.6.|7..5.57.6.',
          low: 52,
          high: 69,
          count: 3,
          skipRoot: true,
          len: 0.8,
          strum: 8,
        },
        bass: [
          `db2:3 ab1:3 f1:2 ab1:2 | eb2:3 bb1:3 g1:2 bb1:2 | ab1:3 eb2:3 c2:2 eb2:2 | f1:3 c2:3 ab1:2 c2:2 |
           db2:3 ab1:3 f1:2 ab1:2 | eb2:3 bb1:3 g1:2 eb1:2 | c2:3 g1:3 e1:2 g1:2 | c2 c2 c2 g1 g1 g1 e1:2 c2 e2`,
        ],
        drums: [
          'bright bright bright turn bright bright bright fill',
          'bright bright bright bright bright bright roll fill',
        ],
      },
    },
    // Down to the river: the clarinet alone in front, the brushes only stir.
    river: {
      chords: 'Bbm7 | Bbm7 | Fm7 | Fm7 | Gbmaj7 | Gbmaj7 | C7 | C7',
      parts: {
        clar: [
          `~f4:6 ab4:2 bb4:2 | db5:5 c5 bb4:4 | ~c5:6 ab4:2 g4:2 | f4:5 g4 ab4:4 |
           ~bb4:6 db5:2 f5:2 | eb5:5 db5 bb4:4 | c5:3 bb4:3 g4:2 e4:2 | ~c4:8 _:2`,
          `_:2 f4 ab4 bb4 db5 ~f5:4 | eb5:3 db5:3 c5:2 bb4:2 | ~ab4:5 g4 f4:4 | _:2 c4 f4 ab4 c5 ~eb5:4 |
           ~db5:6 bb4:2 gb4:2 | f4 gb4 bb4 db5 f5:2 eb5:2 db5:2 | ~c5:5 db5 bb4:4 | %~g4:8 _:2`,
        ],
        vibes: {
          comp: '4.....3...|4..3......',
          low: 60,
          high: 77,
          count: 3,
          skipRoot: true,
          len: 2.6,
        },
        bass: `bb1:6 f1:4 | bb1:3 f1:3 ab1:2 bb1:2 | f1:6 c2:4 | f1:3 c2:3 ab1:2 f1:2 | gb1:6 db2:4 | gb1:3 bb1:3 db2:2 bb1:2 | c2:6 g1:4 | c2:3 bb1:3 g1:2 e1:2`,
        drums: [
          'soft soft soft softB soft soft softB turn',
          'softB softB softB softB softB softB softB turn',
        ],
      },
    },
    // Seven against ten.
    frost: {
      chords: 'Fm9 | Fm9 | Fm9 | Fm9 | Fm9 | Fm9 | C7 | C7',
      parts: {
        ice: [
          ice(0, 6) +
            ' | (bb5 (g5 (e5 (bb5 (g5 (e5 (bb5 (g5 (e5 (g5 | bb5 g5 e5 c6 g5 e5 e6 c6 g6 e6',
        ],
        vibes: [
          '_:10 | _:10 | _:10 | _:10 | (f4+c5:10 | -:10 | (e4+bb4:10 | -:10',
          '_:10 | _:10 | (f4+c5:6 (g4+eb5:4 | (ab4+f5:10 | (g4+eb5:6 (f4+c5:4 | -:10 | (e4+bb4:10 | -:10',
        ],
        bass: [
          '_:10 | _:10 | f1:3 _:7 | _:10 | f1:3 c2:3 _:4 | f1:3 c2:3 eb2:2 c2:2 | c2:3 g1:3 e1:2 g1:2 | c2 c2 c2 g1 g1 g1 e1:2 c2 e2',
        ],
        drums: [
          'none none tick tick tickB tickB solo1 roll',
          'none stirs stirs tick tickB tickB solo1 fill',
        ],
      },
    },
    solo: {
      chords: 'Fm9 | Fm9 | Dbmaj7 | Eb6 | Fm9 | Ab6 | Bbm7 | C7',
      parts: {
        vibes: [
          `>f5 ab5 c6 bb5 ab5 f5 eb5 c5 _ c5 | eb5 f5 _ ab5 g5 f5 eb5 c5 bb4 ab4 | >f5 ab5 c6 ab5 _ f5 db5 f5 ab5 c6 | bb5 g5 eb5 g5 f5 eb5 bb4 g4 _ bb4 |
           >c5 eb5 g5 bb5 ab5 g5 f5 eb5 c5 d5 | eb5 ab5 c6 eb6 _ c6 ab5 f5 eb5 c5 | >db5 f5 ab5 c6 bb5 ab5 f5 db5 bb4 c5 | e5 g5 bb5 db6 c6 bb5 g5 e5 c5 e5`,
          `>c5+f5:3 _ c5+f5:2 _:2 ab5 g5 | f5 eb5 c5 bb4 ab4 c5 f5 ab5 c6:2 | >ab4+f5:3 _ ab4+f5:2 _:2 c6 ab5 | g5 f5 eb5 bb4 g4 bb4 eb5 g5 bb5:2 |
           >c6 bb5 ab5 g5 f5 eb5 f5 g5 ab5 bb5 | c6:3 ab5:3 eb5:2 c5:2 | >bb5 ab5 f5 db5 bb4 db5 f5 ab5 bb5 db6 | c6:3 bb5:3 g5:2 e5:2`,
        ],
        guitar: {
          comp: '6..5......|...5..6.4.',
          low: 50,
          high: 67,
          count: 3,
          skipRoot: true,
          len: 0.7,
          strum: 8,
        },
        bass: [
          `f1:2 g1:2 ab1:2 c2:2 eb2:2 | f2:2 eb2:2 c2:2 ab1:2 c2:2 | db2:2 c2:2 ab1:2 f1:2 ab1:2 | eb2:2 bb1:2 g1:2 bb1:2 eb2:2 |
           f1:2 ab1:2 c2:2 eb2:2 c2:2 | ab1:2 c2:2 eb2:2 f2:2 eb2:2 | bb1:2 db2:2 f2:2 db2:2 bb1:2 | c2:2 bb1:2 g1:2 e1:2 c2:2`,
        ],
        drums: [
          'skate skate skate turn skate skate skate turnB',
          'skate skate skate skate bright bright bright turnB',
        ],
      },
    },
    // Two bars each: tune, brushes, bass, brushes.
    trade: {
      chords: 'Fm9 | Fm9 | Fm9 | Fm9 | Bbm7 | Bbm7 | C7 | C7',
      parts: {
        vibes: [
          '>f5 ab5 c6 f5 ab5 c6 bb5:2 ab5:2 | c6:3 ab5:3 >f5:4 | _:10 | _:10 | _:10 | _:10 | _:10 | _:10',
          null,
        ],
        clar: [
          null,
          'c4 f4 g4 ab4 c5 eb5 f5:2 eb5:2 | c5:3 ab4:3 >f4:4 | _:10 | _:10 | _:10 | _:10 | _:10 | _:10',
        ],
        bass: [
          `f1:3 c2:3 eb2:2 c2:2 | f1:3 c2:3 f1:4 | _:10 | _:10 | bb1 db2 f2 ab2 f2 db2 bb1 ab1 f1 ab1 | bb1:3 f1:3 db2:2 bb1:2 | _:10 | _:8 e1 g1`,
          `f1:3 c2:3 eb2:2 c2:2 | f1:3 c2:3 f1:4 | _:10 | _:10 | f2:2 db2 bb1 ab2 f2 db2 ab1 f1:2 | bb1 c2 db2 f2 ab2 f2 db2 c2 bb1 ab1 | _:10 | _:8 e1 g1`,
        ],
        drums: [
          'skate turnB solo1 solo1 skate turnB solo2 solo2',
          'bright turnB solo2 solo1 skate turnB solo1 fill',
        ],
      },
    },
    rise: {
      chords: 'C7 | C7 | C7 | C7',
      parts: {
        vibes:
          '>e5:3 g5:3 bb5:2 c6:2 | >e5:3 g5:3 bb5:2 c6:2 | >g5 bb5 c6 g5 bb5 c6 g5 c6 g5 c6 | >c6 bb5 g5 c6 bb5 g5 e5 g5 bb5 c6',
        bass: 'c2:3 c2:3 c2:2 c2:2 | c2:3 c2:3 c2:2 c2:2 | c2 c2 c2 c2 c2 c2 c2 c2 c2 c2 | c2 c2 bb1 bb1 ab1 ab1 g1 g1 e1 e1',
        drums: 'tickB roll push fill',
      },
    },
    lastFirst: {
      chords: 'Fm7 | Fm7 | Db6 | Eb6 | Fm7 | Ab6 | Bbm7 | C7',
      parts: {
        vibes: `>c5+c6:3 ab4+ab5:3 bb4+bb5:2 c5+c6:2 | f5 ab5 c6 f5 c6 eb5 c5:4 | >db5+db6:3 c5+c6:3 ab4+ab5:2 f4+f5:2 | g4+g5:3 bb4 eb5 g5 bb5:4 |
           >c5+c6:3 ab4+ab5:3 bb4+bb5:2 c5+c6:2 | eb5 ab5 c6 eb5 ab5 f5 ab5:4 | g5:3 f5:3 db5:2 bb4:2 | c5 e5 g5 bb5 c6 bb5 g5 e5 g5 bb5`,
        clar: `c5:3 ab4:3 bb4:2 c5:2 | ~f5:5 eb5 c5:4 | db5:3 c5:3 ab4:2 f4:2 | ~g4:6 _:4 |
           c5:3 ab4:3 bb4:2 c5:2 | ~eb5:5 f5 ab5:4 | g5:3 f5:3 db5:2 bb4:2 | ~c5:6 e5:2 g5:2`,
        guitar: {
          comp: '7.67.67.7.|7.67.67.76',
          low: 52,
          high: 69,
          count: 3,
          skipRoot: true,
          len: 0.5,
          strum: 6,
        },
        bass: `f1 f1 f1 c2 c2 c2 eb2 eb2 c2 c2 | f1 f1 f1 c2 c2 ab1 bb1 bb1 c2 c2 | db2 db2 db2 ab1 ab1 ab1 f1 f1 ab1 ab1 | eb2 eb2 eb2 bb1 bb1 bb1 g1 g1 bb1 bb1 |
           f1 f1 f1 c2 c2 c2 eb2 eb2 c2 c2 | ab1 ab1 ab1 eb2 eb2 eb2 c2 c2 ab1 ab1 | bb1 bb1 bb1 f1 f1 f1 ab1 ab1 bb1 bb1 | c2 c2 c2 g1 g1 g1 e1 e1 g1 g1`,
        drums: 'race race race turn race race race fill',
      },
    },
    lastLights: {
      chords: 'Db6 | Eb | Ab | Fm7 | Dbmaj7 | Eb | C7 | C7',
      parts: {
        vibes: [
          `>f5+ab5:3 f5 ab5 f5 db5:2 f5:2 | eb5+g5:3 eb5 g5 eb5 bb4:4 | >c5 eb5 ab5 c5 eb5 ab5 c6:2 eb6:2 | c5+ab5:4 c6 ab5 g5:2 f5:2 |
           >f5 ab5 c6 f5 ab5 c6 db6:2 c6:2 | g5+bb5:3 g5 bb5 g5 eb5:4 | >e5 g5 bb5 e5 g5 bb5 c6:2 bb5:2 | e5+c6 g5 bb5 e5 g5 bb5 c6 bb5 c6 e6`,
          `>ab5 c6 f6 ab5 c6 f6 ab5 f5 db5 f5 | g5 bb5 eb6 g5 bb5 eb6 g5 eb5 bb4 eb5 | >c6 ab5 eb5 c6 ab5 eb5 c6 ab5 c6 eb6 | c6 ab5 f5 c6 ab5 f5 g5:2 f5:2 |
           >f5 ab5 c6 f5 ab5 c6 f6 c6 ab5 c6 | bb5 g5 eb5 bb5 g5 eb5 g5:2 bb5:2 | >c6 bb5 g5 c6 bb5 g5 e5 g5 bb5 g5 | c6 g5 e5 c6 g5 e5 c6 bb5 c6 e6`,
        ],
        clar: `ab4:3 f4:3 db4:2 f4:2 | g4:3 eb4:3 bb3:4 | c4:3 eb4:3 ab4:2 c5:2 | ~ab4:6 g4:2 f4:2 |
           f4:3 ab4:5 ab4:2 | bb4:3 g4:3 eb4:4 | e4:3 g4:3 bb4:2 c5:2 | ~c5:10`,
        ice: '>ab6:3 f6:3 db6:2 f6:2 | g6:3 eb6:3 bb5:4 | >c6:3 eb6:3 ab6:2 c7:2 | ab6:6 g6:2 f6:2 | >f6:3 ab6:3 c7:2 ab6:2 | bb6:3 g6:3 eb6:4 | >e6:3 g6:3 bb6:2 c7:2 | c7:6 _:4',
        guitar: {
          comp: '7.67.67.7.|7.67.67.76',
          low: 52,
          high: 69,
          count: 3,
          skipRoot: true,
          len: 0.5,
          strum: 6,
        },
        bass: `db2 db2 db2 ab1 ab1 ab1 f1 f1 ab1 ab1 | eb2 eb2 eb2 bb1 bb1 bb1 g1 g1 bb1 bb1 | ab1 ab1 ab1 eb2 eb2 eb2 c2 c2 eb2 eb2 | f1 f1 f1 c2 c2 c2 ab1 ab1 c2 c2 |
           db2 db2 db2 ab1 ab1 ab1 f1 f1 ab1 ab1 | eb2 eb2 eb2 bb1 bb1 bb1 g1 g1 eb1 eb1 | c2 c2 c2 g1 g1 g1 e1 e1 g1 g1 | c2 c2 c2 g1 g1 g1 e1 e1 c2 e2`,
        drums: 'race race race turn race race race fill',
      },
    },
    win: {
      chords: 'Db Eb | F | Db Eb | F | F6 | F6',
      slow: 0.9,
      parts: {
        vibes:
          '>f5+ab5:3 f5:2 _ g5+bb5:4 | >a5+c6:3 f5:3 a5:2 c6:2 | >f5+ab5:3 ab5:2 _ bb5+eb6:4 | >a5+c6:3 >a5+c6:3 >a5+c6:4 | >a5+f6:10 | -:10',
        clar: 'db5:5 _ eb5:4 | ~f5:6 c5:4 | db5:5 _ eb5:4 | f5:2 _ f5:2 _ ~f5:4 | -:7 _:3 | _:10',
        ice: 'f6:3 db6:3 g6:2 eb6:2 | a6 f6 c6 a6 f6 c6 a5 c6 f6 a6 | f6:3 ab6:3 bb6:2 eb6:2 | c7:3 c7:3 c7:4 | (f6 (a6 (c7 _:7 | _:10',
        bass: 'db2 db2 db2 ab1 ab1 eb2 eb2 eb2 bb1 g1 | f1 f1 f1 c2 c2 c2 f2:2 c2:2 | db2 db2 db2 ab1 ab1 eb2 eb2 eb2 g1 bb1 | f1:3 f1:3 f1:4 | f1:10 | -:10',
        drums: 'race race race hits hit none',
      },
    },
    podium: {
      chords: 'Bbm7 | C7 | Dbmaj7 | Fm9 | Fm9',
      slow: 0.82,
      parts: {
        vibes: '>db5:3 f5:3 ab5:2 g5:2 | e5:3 g5:3 bb5:4 | ab5:3 f5:3 c5:4 | g4+c5:10 | -:10',
        clar: '~f4:6 bb4:4 | ~bb4:6 e4:4 | ~f4:6 ab4:4 | ~g4:9 _ | _:10',
        ice: '_:10 | _:10 | _:10 | _:6 (g5 (c6 (eb6 (g6 | _:10',
        bass: 'bb1:3 f1:3 ab1:2 bb1:2 | c2:3 g1:3 e1:2 c2:2 | db2:3 ab1:3 f1:4 | f1:10 | -:10',
        drums: 'walk walk soft stirs none',
      },
    },
    lost: {
      chords: 'Bbm7 | Ab | Gbmaj7 | C7 | Fm',
      slow: 0.58,
      parts: {
        clar: '~db5:5 c5 bb4:4 | ~c5:5 bb4 ab4:4 | ~bb4:5 ab4 gb4:4 | %~e4:8 _:2 | _:10',
        vibes: '(ab4+db5:10 | (ab4+c5:10 | (db4+bb4:10 | (bb4+e5:10 | _:3 (c4+f4:7',
        bass: 'bb1:6 f1:4 | ab1:6 eb1:4 | gb1:10 | c2:8 _:2 | _:3 f1:7',
        drums: 'stirs stirs stirs none none',
      },
    },
    // Snow falls: the same tune, counted slowly.
    calmFirst: {
      pace: 0.58,
      chords: 'Fm7 | Fm7 | Db6 | Eb6 | Fm7 | Ab6 | Bbm7 | C7',
      parts: {
        vibes: [
          `(c5:3 (ab4:3 (bb4:2 (c5:2 | (f5:5 (eb5 (c5:4 | (db5:3 (c5:3 (ab4:2 (f4:2 | (g4:10 |
           (c5:3 (ab4:3 (bb4:2 (c5:2 | (eb5:5 (f5 (ab5:4 | (g5:3 (f5:3 (db5:2 (bb4:2 | (c5:10`,
          '(g4+c5:10 | _:6 (c5:4 | (f4+ab4:10 | _:6 (bb4:4 | (g4+c5:10 | _:6 (eb5:4 | (f4+db5:10 | (g4+bb4:10',
        ],
        clar: [
          null,
          `(c4:3 (ab3:3 (bb3:2 (c4:2 | (~f4:5 (eb4 (c4:4 | (db4:3 (c4:3 (ab3:2 (f3:2 | (~g3:8 _:2 |
           (c4:3 (ab3:3 (bb3:2 (c4:2 | (~eb4:5 (f4 (ab4:4 | (g4:3 (f4:3 (db4:2 (bb3:2 | (~c4:8 _:2`,
        ],
        bass: '(f1:6 (c2:4 | (f1:6 (eb2:4 | (db2:6 (ab1:4 | (eb2:6 (bb1:4 | (f1:6 (c2:4 | (ab1:6 (eb2:4 | (bb1:6 (f1:4 | (c2:6 (g1:4',
        drums: 'stirs soft stirs soft stirs soft stirs soft',
      },
    },
    calmRiver: {
      pace: 0.58,
      chords: 'Bbm7 | Bbm7 | Fm7 | Fm7 | Gbmaj7 | Gbmaj7 | C7 | C7',
      parts: {
        ice: [
          `(f5:6 (ab5:2 (bb5:2 | (db6:5 (c6 (bb5:4 | (c6:6 (ab5:2 (g5:2 | (f5:5 (g5 (ab5:4 |
           (bb5:6 (db6:2 (f6:2 | (eb6:5 (db6 (bb5:4 | (c6:3 (bb5:3 (g5:2 (e5:2 | (c5:10`,
        ],
        vibes: { comp: '4.....3...', low: 58, high: 75, count: 3, skipRoot: true, len: 2.6 },
        bass: '(bb1:6 (f1:4 | (bb1:10 | (f1:6 (c2:4 | (f1:10 | (gb1:6 (db2:4 | (gb1:10 | (c2:6 (g1:4 | (c2:10',
        drums: 'stirs',
      },
    },
  },
  forms: {
    calm: ['calmFirst', 'calmRiver', 'calmFirst'],
    grid: ['grid'],
    road: [
      'first',
      'first',
      'lights',
      'river',
      'first',
      'solo',
      'lights',
      'frost',
      'trade',
      'first',
      'solo',
      'lights',
      'river',
      'trade',
      'frost',
      'lights',
    ],
    last: ['rise', 'lastFirst', 'lastLights', 'lastFirst', 'lastLights'],
    win: ['win'],
    podium: ['podium'],
    lost: ['lost'],
  },
}
