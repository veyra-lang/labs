// Port Ember. A bazaar between the cranes at night: a saz through a fuzz pedal, a cheap organ, a
// clay drum and somebody who hits a pipe. The scale is hijaz on d (d, e flat, f sharp, g, a, b flat,
// c); its second step is played a little high and its third a little low, as a long neck has it.
export const ember = {
  id: 'ember',
  name: 'Crane Bazaar',
  bpm: 127,
  trim: 0.8,
  beats: 4,
  lift: 2,
  land: ['kick', 'pipe'],
  frets: { 3: 0.2, 6: -0.16 },
  room: { kind: 'yard', seconds: 1.1, size: 1.8, bright: 5200 },
  // mix: saz=-7 clean=-9 drone=-14.5 organ=-9.5 stab=-15 bass=-7.5 kick=-10.5 snare=-14 hat=-22 dum=-12.5 tek=-16.5 ka=-22 pipe=-18.5 zill=-22 clap=-19 crash=-20 tamb=-23
  players: {
    saz: {
      voice: 'saz',
      touch: [0.5, 0.85],
      frets: 1,
      grid: 4,
      gain: -12.5,
      pan: 0.08,
      room: 0.2,
      part: 'lead',
      loose: 4,
      sound: { fuzz: 11 },
    },
    clean: {
      voice: 'saz',
      touch: [0.5, 0.85],
      frets: 1,
      grid: 4,
      gain: -11,
      pan: -0.1,
      room: 0.28,
      part: 'lead',
      loose: 5,
    },
    drone: {
      voice: 'saz',
      gain: -16,
      pan: 0.45,
      room: 0.16,
      part: 'comp',
      every: 3,
      life: 0.6,
      loose: 4,
    },
    organ: {
      voice: 'combo',
      frets: 1,
      grid: 4,
      gain: -15,
      pan: -0.3,
      room: 0.18,
      part: 'lead',
      late: 3,
      loose: 5,
      sound: {
        reeds: [
          [1, 1],
          [2, 0.8],
          [3, 0.45],
          [4, 0.3],
        ],
      },
    },
    stab: { voice: 'combo', gain: -19.5, pan: -0.45, room: 0.2, part: 'comp', every: 3, loose: 5 },
    bass: { voice: 'pick', grid: 4, gain: -9.5, room: 0.03, part: 'bass', late: 2, loose: 4 },
    kick: {
      voice: 'kick',
      drum: 1,
      gain: -10.5,
      room: 0.05,
      part: 'beat',
      loose: 3,
      sound: { f: 54, ring: 0.28, click: 2100 },
    },
    snare: {
      voice: 'snare',
      drum: 1,
      gain: -10.5,
      pan: 0.06,
      room: 0.18,
      part: 'beat',
      late: 5,
      loose: 4,
      sound: { f: 178 },
    },
    hat: { voice: 'hat', drum: 1, gain: -15, pan: 0.32, room: 0.04, part: 'top', loose: 4 },
    dum: {
      voice: 'darbuka',
      drum: 1,
      gain: -10.5,
      pan: -0.22,
      room: 0.16,
      part: 'beat',
      loose: 5,
      sound: { hit: 'dum' },
    },
    tek: {
      voice: 'darbuka',
      drum: 1,
      gain: -13,
      pan: -0.28,
      room: 0.18,
      part: 'beat',
      loose: 5,
      life: 0.22,
      takes: 4,
      sound: { hit: 'tek' },
    },
    ka: {
      voice: 'darbuka',
      drum: 1,
      gain: -10.5,
      pan: -0.16,
      room: 0.16,
      part: 'top',
      loose: 6,
      life: 0.14,
      takes: 4,
      sound: { hit: 'ka' },
    },
    pipe: {
      voice: 'pipe',
      m: 71,
      drum: 1,
      gain: -17.5,
      pan: 0.55,
      room: 0.45,
      part: 'spark',
      loose: 6,
    },
    low: { voice: 'pipe', m: 59, drum: 1, gain: -18, pan: 0.5, room: 0.5, part: 'spark', loose: 6 },
    zill: { voice: 'zill', drum: 1, gain: -17, pan: -0.55, room: 0.2, part: 'top', loose: 6 },
    clap: { voice: 'clap', drum: 1, gain: -15.5, pan: -0.05, room: 0.25, part: 'spark', loose: 9 },
    tamb: { voice: 'tamb', drum: 1, gain: -16.5, pan: 0.4, room: 0.08, part: 'top', loose: 6 },
    crash: { voice: 'crash', drum: 1, gain: -13, pan: 0.3, room: 0.1, part: 'beat', loose: 3 },
  },
  drums: {
    // dum tek, tek dum, tek: the old walk of the bazaar, sixteen steps.
    bazaar: {
      dum: '9.......8.......',
      tek: '..7...6.....7...',
      ka: '....3.4...4..344|.3..4.3...4.3.44',
    },
    street: {
      dum: '9.......8.......',
      tek: '..7...6.....7...',
      ka: '....3.4...4..344|.3..4.3...4.3.44',
      kick: '8.....5.8.......|8.....5.8..5....',
      snare: '....7.......8...|....7.......8..3',
      hat: '6.4.6.4.6.4.6.4.',
    },
    drive: {
      kick: '8..7..5.8.7.....|8..7..5.8..7..5.',
      snare: '....8..3.2..8..4',
      hat: '7.4.6.4.7.4.6.44',
      tek: '..6...5.....6...',
      ka: '3...3...3.3...33',
      tamb: '....5.......5...',
    },
    fillA: {
      kick: '8.....7.8.......',
      snare: '....8.......6688',
      dum: '8.......8..8....',
      tek: '..7...6.88.8.88.',
    },
    fillB: {
      kick: '8...8...8...8...',
      dum: '8..8..8.8.8.....',
      tek: '.66.66.6.6.68888',
      snare: '............7788',
    },
    clank: { pipe: '7.....5.....6...', low: '................' },
    clankB: { pipe: '7.....5.....6.4.', dum: '8.......7.......' },
    clankC: {
      pipe: '7.....5.....6...',
      dum: '8.......7.......',
      tek: '..6...6.....6...',
      ka: '....3.3...3..333',
    },
    dance: {
      dum: '9.......8.......',
      tek: '..8...7.....8...',
      ka: '3...4.4.3.4..444|.4..4.4.34..4.44',
      clap: '....7.......7.7.|....7.......7...',
      zill: '6...6...6...6...|6...6...6.5.6.5.',
    },
    danceB: {
      dum: '9..7....8.......',
      tek: '..8...77..7.8.88',
      ka: '.4..44..44.4....',
      clap: '....7.......7.7.',
      zill: '6.5.6.5.6.5.6.5.',
      kick: '8.......8.......',
    },
    chor: {
      crash: '6...............|................|................|................',
      kick: '8..7..7.8..7....|8..7..7.8.7...5.',
      snare: '....8..3.2..8..3',
      hat: '7...6...7...6...',
      tamb: '6.4.7.4.6.4.7.4.',
      zill: '..5...5...5...5.',
    },
    ship: {
      kick: '9.........6.....',
      snare: '........8.......',
      low: '7...............|................',
      hat: '5...4...5...4...',
      dum: '......6......66.',
    },
    shipFill: {
      kick: '9.........6.....',
      snare: '........8.....88',
      dum: '......8..8..8...',
      tek: '.......7..77.77.',
    },
    dust: { dum: '6...............', tek: '......3.........' },
    push: { kick: '8...8...8...8...', snare: '4445556667778889', dum: '8..8..8.8..8..8.' },
    race: {
      crash: '7...............|................',
      kick: '8..78...8..78..5|8..78..78..78...',
      snare: '....8..3.3..8.34',
      hat: '7.6.7.6.7.6.7.6.',
      tamb: '6.5.7.5.6.5.7.5.',
      tek: '..7...6...7.7.66',
      dum: '8.......8.......',
      clap: '....6.......6...',
    },
    shots: {
      kick: '9..9..9.9...9...',
      snare: '8..8..8.8...8...',
      crash: '7.......7...7...',
      dum: '9..9..9.9...9...',
    },
    hit: {
      crash: '8...............',
      kick: '9...............',
      snare: '8...............',
      low: '7...............',
    },
    none: { dum: '................' },
    calm: { dum: '5.......4.......', tek: '......3.....3...', ka: '..2.......2...2.' },
  },
  sections: {
    grid: {
      chords: 'D5 | D5 | D5 | D5',
      parts: {
        clean:
          '>d4:8 eb4:4 f#4:4 | ~d4:12 _:4 | a4:4 bb4:2 a4:2 g4:2 f#4:2 eb4:4 | *>d4:12 a3 c4 d4 eb4',
        bass: '_:16 | _:16 | d2:6 d2:6 a1:4 | d2:4 d2:4 d2:2 c2:2 a1:2 c2:2',
        drums: 'clank clankB clankC fillB',
      },
    },
    riff: {
      chords: 'D5 | Eb D5 | D5 | Cm D5 | D5 | Eb D5 | Gm D5 | Cm D5',
      parts: {
        saz: [
          `>d4:2 d4 eb4 f#4:2 eb4 d4 >a4:2 g4 f#4 g4 f#4 eb4 d4 | >eb4:2 eb4 f#4 g4:2 f#4 eb4 ~d4:6 _:2 |
           >a4:2 bb4 a4 g4:2 a4 g4 >f#4:2 g4 f#4 eb4 f#4 eb4 d4 | c4:2 d4 eb4 f#4 g4 f#4 eb4 >d4:4 d4:2 _:2 |
           >d4:2 d4 eb4 f#4:2 eb4 d4 >a4:2 g4 f#4 g4 f#4 eb4 d4 | >eb4:2 eb4 f#4 g4:2 f#4 eb4 ~d4:6 _:2 |
           >bb4:2 bb4 a4 g4:2 a4 bb4 >a4:2 bb4 a4 g4 f#4 eb4 d4 | c4:2 d4 eb4 f#4 g4 f#4 eb4 >d4:4 a3 c4 d4 eb4`,
          `>d4 d4 d4 eb4 f#4:2 eb4 d4 >a4 a4 g4 f#4 g4 f#4 eb4 d4 | >eb4 eb4 eb4 f#4 g4 a4 g4 f#4 ~d4:6 _:2 |
           >a4 a4 bb4 a4 g4 g4 a4 g4 >f#4 f#4 g4 f#4 eb4 f#4 eb4 d4 | c4 c4 d4 eb4 f#4 g4 a4 bb4 >a4:4 d4:2 _:2 |
           >d4 d4 d4 eb4 f#4:2 eb4 d4 >d5 c5 bb4 a4 g4 f#4 eb4 d4 | >eb4 eb4 eb4 f#4 g4 a4 g4 f#4 ~d4:6 _:2 |
           >bb4 a4 bb4 c5 d5:2 c5 bb4 >a4 bb4 a4 g4 f#4 g4 f#4 eb4 | c4 d4 eb4 f#4 g4 f#4 eb4 c4 >d4:4 f#4 g4 a4 c5`,
          `*>d4:4 *f#4:2 eb4 d4 *>a4:4 g4 f#4 eb4 d4 | *>eb4:4 *g4:2 f#4 eb4 *d4:6 _:2 |
           *>a4:4 *g4:2 a4 g4 *>f#4:4 eb4 f#4 eb4 d4 | *c4:4 f#4 g4 f#4 eb4 *>d4:6 _:2 |
           *>d5:4 *c5:2 bb4 a4 *>bb4:4 a4 g4 f#4 g4 | *>g4:4 *bb4:2 a4 g4 *f#4:6 _:2 |
           *>bb4:4 *a4:2 g4 a4 *f#4:4 g4 f#4 eb4 d4 | c4:2 d4 eb4 f#4 g4 f#4 eb4 >d4:4 a3 c4 d4 eb4`,
        ],
        bass: [
          `d2:2 d2 d2 _:2 d2 d2 a1:2 a1 a1 c2:2 c2:2 | eb2:2 eb2 eb2 _:2 bb1:2 d2:4 a1:2 c2:2 |
           d2:2 d2 d2 _:2 d2 d2 a1:2 a1 a1 c2:2 c2:2 | c2:2 c2 c2 g1:2 c2:2 d2:4 d2:2 _:2 |
           d2:2 d2 d2 _:2 d2 d2 a1:2 a1 a1 c2:2 c2:2 | eb2:2 eb2 eb2 _:2 bb1:2 d2:4 a1:2 c2:2 |
           g1:2 g1 g1 _:2 bb1:2 d2:4 a1:2 a1:2 | c2:2 c2 c2 g1:2 c2:2 d2:4 a1:2 c2:2`,
          `d2:3 d2 _:2 a1:2 d2:2 c2:2 a1:2 c2:2 | eb2:3 eb2 _:2 bb1:2 d2:4 d2:2 c2:2 |
           d2:3 d2 _:2 a1:2 d2:2 c2:2 a1:2 a1:2 | c2:3 c2 _:2 g1:2 d2:4 d2:2 _:2 |
           d2:3 d2 _:2 a1:2 d2:2 c2:2 a1:2 c2:2 | eb2:3 eb2 _:2 bb1:2 d2:4 d2:2 c2:2 |
           g1:3 g1 _:2 d2:2 d2:4 a1:2 a1:2 | c2:3 c2 _:2 g1:2 d2:2 d2:2 a1:2 c2:2`,
        ],
        drone: {
          comp: '6...6.55....6.55|6.556...6.55....',
          low: 50,
          high: 60,
          count: 2,
          len: 0.4,
          strum: 6,
        },
        drums: [
          'street street street fillA street street street fillB',
          'drive drive drive fillA drive drive drive fillB',
        ],
      },
    },
    verse: {
      chords: 'D5 | D5 | Cm | D5 | D5 | Eb | Cm | D5',
      parts: {
        clean: [
          `>a4:3 bb4 a4:2 g4:2 f#4:2 g4:2 ~a4:4 | _:4 a4 bb4 c5 bb4 a4:2 g4:2 f#4:4 | >g4:3 a4 g4:2 f#4:2 eb4:2 f#4:2 ~g4:4 | _:4 f#4 g4 f#4 eb4 ~d4:8 |
           >d5:3 eb5 d5:2 c5:2 bb4:2 c5:2 ~d5:4 | _:4 d5 eb5 d5 c5 bb4:2 a4:2 g4:4 | >c5:2 bb4 a4 bb4:2 a4 g4 a4:2 g4 f#4 g4 f#4 eb4 f#4 | ~d4:8 a3:2 c4:2 d4:4`,
          `>d5:3 c5 bb4 a4 g4:2 a4:4 a4 bb4 c5 bb4 | ~a4:8 f#4 g4 a4 bb4 a4:4 | >g4:3 a4 bb4 a4 g4 f#4 g4:4 eb4 f#4 g4 a4 | ~f#4:6 eb4:2 ~d4:8 |
           *>d5:6 c5:2 *bb4:4 *a4:4 | *>g4:6 a4:2 *bb4:4 *g4:4 | c5 bb4 a4 bb4 a4 g4 a4 g4 f#4 g4 f#4 eb4 f#4 eb4 d4 c4 | ~d4:12 _:4`,
        ],
        organ: [
          '_:16 | _:16 | _:16 | _:8 a4 bb4 a4 g4 a4:2 _:2 | _:16 | _:16 | _:16 | _:8 f#4 g4 f#4 eb4 d4:2 _:2',
          '_:16 | _:16 | _:16 | _:8 d5 c5 bb4 a4 g4 f#4 g4 a4 | _:16 | _:16 | _:16 | _:8 a4 g4 f#4 g4 a4:2 _:2',
        ],
        bass: `d2:3 d2 _:2 a1:2 d2:2 c2:2 a1:2 c2:2 | d2:3 d2 _:2 a1:2 d2:2 c2:2 a1:2 g1:2 | c2:3 c2 _:2 g1:2 c2:2 eb2:2 g1:2 c2:2 | d2:3 d2 _:2 a1:2 d2:4 a1:2 c2:2 |
           d2:3 d2 _:2 a1:2 d2:2 c2:2 a1:2 c2:2 | eb2:3 eb2 _:2 bb1:2 eb2:2 bb1:2 g1:2 bb1:2 | c2:3 c2 _:2 g1:2 c2:2 eb2:2 g1:2 c2:2 | d2:3 d2 _:2 a1:2 d2:2 a1:2 c2:2 c#2:2`,
        drone: {
          comp: '5...4.44....4.44|5.444...4.44....',
          low: 50,
          high: 60,
          count: 2,
          len: 0.35,
          strum: 6,
        },
        drums: [
          'bazaar bazaar bazaar bazaar street street street fillA',
          'street street street street street street street fillB',
        ],
      },
    },
    chorus: {
      chords: 'Gm | D | Cm7 | D | Gm Cm | F Bb | Gm D | D5',
      parts: {
        organ: [
          `>bb4:4 a4:2 g4:2 a4:6 g4:2 | f#4:4 g4:2 a4:2 d4:8 | >c5:4 bb4:2 a4:2 bb4:6 a4:2 | g4:2 f#4:2 eb4:2 f#4:2 d4:8 |
           >d5:4 c5:2 bb4:2 c5:6 bb4:2 | a4:4 bb4:2 c5:2 bb4:8 | a4:2 bb4:2 a4:2 g4:2 f#4:4 eb4:4 | >d4:12 _:4`,
          `>g4+bb4:4 a4:2 g4:2 a4:6 bb4 a4 | f#4:3 g4 a4:2 bb4:2 a4:8 | >eb4+c5:4 bb4:2 a4:2 bb4:6 c5 bb4 | a4:2 g4:2 f#4:2 g4:2 a4:8 |
           >bb4+d5:4 eb5 d5 c5 bb4 c5:6 d5 c5 | a4+c5:4 d5 c5 bb4 a4 bb4:8 | d5 c5 bb4 a4 bb4 a4 g4 a4 f#4:4 eb4:4 | >d4:12 _:4`,
          `_:12 g4 a4 bb4 d5 | _:8 >d5 c5 bb4 a4 g4 f#4 eb4 d4 | _:12 c5 bb4 a4 g4 | _:8 >a4 bb4 a4 g4 f#4 g4 f#4 eb4 |
           _:8 >g4 bb4 eb5 bb4 g4 bb4 eb5 g5 | >f5 c5 a4 c5 f5 c5 a4 c5 d5 bb4 f4 bb4 d5 bb4 f4 bb4 | _:8 >f#4 a4 d5 a4 eb4 g4 c5 g4 | >f#4+d5:4 >f#4+d5:4 >f#4+d5:4 _:4`,
        ],
        clean: [
          null,
          null,
          `*>bb4:4 a4:2 g4:2 *a4:6 g4:2 | f#4:4 g4:2 a4:2 *d4:8 | *>c5:4 bb4:2 a4:2 *bb4:6 a4:2 | g4:2 f#4:2 eb4:2 f#4:2 *d4:8 |
           *>d5:4 c5:2 bb4:2 *c5:6 bb4:2 | *a4:4 bb4:2 c5:2 *bb4:8 | a4:2 bb4:2 a4:2 g4:2 *f#4:4 *eb4:4 | *>d4:12 _:4`,
        ],
        saz: [
          null,
          `_:8 d4 d4 eb4 f#4 g4:4 | _:8 f#4 g4 a4 g4 f#4 eb4 d4:2 | _:8 eb4 eb4 f#4 g4 a4:4 | _:8 d5 c5 bb4 a4 g4 f#4 eb4 d4 |
           >g4:4 bb4:4 >g4:4 eb4:4 | >f4:4 a4:4 >d4:4 f4:4 | g4:2 bb4:2 g4:2 d4:2 a4:4 f#4:4 | >d4 d4 eb4 f#4 g4 f#4 eb4 d4 c4 d4 eb4 f#4 g4 a4 bb4 c5`,
          null,
        ],
        stab: { comp: '....7.......7...|....7..5....7...', low: 58, high: 74, count: 3, len: 0.3 },
        drone: { comp: '7..56.5.7..56.55', low: 50, high: 67, count: 3, len: 0.3, strum: 7 },
        bass: `g1:3 g1 bb1:2 d2:2 g1:3 g1 bb1:2 d2:2 | d2:3 d2 a1:2 a1:2 d2:3 d2 c2:2 a1:2 | c2:3 c2 g1:2 g1:2 c2:3 c2 eb2:2 g1:2 | d2:3 d2 a1:2 a1:2 d2:3 d2 a1:2 d2:2 |
           g1:3 g1 bb1:2 g1:2 c2:3 c2 eb2:2 c2:2 | f1:3 f1 a1:2 c2:2 bb1:3 bb1 d2:2 bb1:2 | g1:3 g1 bb1:2 g1:2 d2:3 d2 a1:2 a1:2 | d2:3 d2 a1:2 a1:2 d2:2 c2:2 a1:2 c2:2`,
        drums: [
          'chor chor chor fillA chor chor chor fillB',
          'chor chor chor chor chor chor push fillB',
        ],
      },
    },
    // Only hands and clay; the bass asks, the pipe answers.
    dance: {
      chords: 'D5 | D5 | D5 | D5 | D5 | D5 | Cm | D5',
      parts: {
        bass: [
          `>d2:2 d2 eb2 f#2:2 eb2 d2 a2:4 _:4 | _:16 | >d2:2 d2 eb2 f#2:2 eb2 d2 c2:4 _:4 | _:12 a1:2 c2:2 |
           >d2:2 d2 eb2 f#2:2 eb2 d2 a2:2 g2 f#2 g2 f#2 eb2 d2 | _:16 | c2:2 c2 d2 eb2:2 d2 c2 g1:4 c2:4 | d2:4 _:8 a1:2 c2:2`,
          `>a2:2 a2 g2 f#2:2 g2 f#2 eb2:2 f#2 eb2 d2:4 | _:16 | >a2:2 a2 g2 f#2:2 g2 f#2 eb2:2 d2 c2 d2:4 | _:12 d2:2 c2:2 |
           >d2:2 d2 eb2 f#2:2 eb2 d2 a2:2 g2 f#2 g2 f#2 eb2 d2 | _:16 | c2:2 c2 d2 eb2:2 d2 c2 g1:4 c2:4 | d2:4 _:8 a1:2 c2:2`,
        ],
        clean: [
          null,
          '_:16 | d5 c5 bb4 a4 bb4 a4 g4 f#4 g4 f#4 eb4 f#4 ~d4:4 | _:16 | a4 bb4 a4 g4 f#4 g4 f#4 eb4 ~d4:8 | _:16 | d5 eb5 d5 c5 bb4 c5 bb4 a4 g4 a4 g4 f#4 eb4 f#4 g4 a4 | _:16 | *>d5:12 _:4',
        ],
        drums: [
          'dance danceB dance danceB dance danceB dance fillB',
          'danceB dance danceB dance danceB danceB dance fillB',
        ],
      },
    },
    solo: {
      chords: 'D5 | D5 | Cm | D5 | Eb | D5 | Cm | D5',
      parts: {
        organ: [
          `>d5:2 c5 bb4 a4:2 bb4 c5 d5:4 _:2 a4:2 | bb4 a4 g4 f#4 g4 a4 bb4 a4 f#4:4 _:4 | >c5:2 bb4 a4 g4:2 a4 bb4 c5:4 _:2 g4:2 | a4 g4 f#4 eb4 f#4 g4 a4 f#4 d4:4 _:4 |
           >g4 bb4 eb5 bb4 g4 bb4 eb5 bb4 d5 bb4 g4 bb4 d5 bb4 c5 bb4 | >a4 d5 a4 f#4 a4 d5 a4 f#4 a4:4 f#4 g4 a4 bb4 | >c5 g4 eb4 g4 c5 g4 eb4 g4 d5 c5 bb4 a4 g4 f#4 eb4 f#4 | >d4:6 _:10`,
          `_:4 >f#5 eb5 d5 c5 >eb5 d5 c5 bb4 >d5 c5 bb4 a4 | >c5 bb4 a4 g4 >bb4 a4 g4 f#4 a4:4 _:4 | >eb5:2 eb5 d5 c5:2 d5 eb5 g5:4 eb5 d5 c5 bb4 | >a4:3 bb4 a4:3 g4 f#4:4 _:4 |
           >bb4:2 g4 bb4 eb5:2 bb4 eb5 g5:2 eb5 g5 bb5:4 | >a5 f#5 d5 a4 f#5 d5 a4 f#4 d5 a4 f#4 d4 f#4 g4 a4 c5 | >eb5 d5 c5 eb5 d5 c5 eb5 d5 c5 bb4 a4 bb4 a4 g4 f#4 eb4 | >d4:4 d5:2 _:10`,
        ],
        drone: {
          comp: '6...6.55....6.55|6.556...6.55....',
          low: 50,
          high: 60,
          count: 2,
          len: 0.35,
          strum: 6,
        },
        bass: `d2:3 d2 _:2 a1:2 d2:2 c2:2 a1:2 c2:2 | d2:3 d2 _:2 a1:2 d2:2 c2:2 a1:2 g1:2 | c2:3 c2 _:2 g1:2 c2:2 eb2:2 g1:2 c2:2 | d2:3 d2 _:2 a1:2 d2:4 a1:2 c2:2 |
           eb2:3 eb2 _:2 bb1:2 eb2:2 bb1:2 g1:2 bb1:2 | d2:3 d2 _:2 a1:2 d2:2 c2:2 a1:2 c2:2 | c2:3 c2 _:2 g1:2 c2:2 eb2:2 g1:2 c2:2 | d2:3 d2 _:2 a1:2 d2:2 a1:2 c2:2 c#2:2`,
        drums: [
          'drive drive drive fillA drive drive drive fillB',
          'drive drive drive drive drive drive push fillB',
        ],
      },
    },
    // A ship passes: half the time, low fuzz, the pipe as its bell.
    ship: {
      chords: 'D5 | D5 | C5 | C5 | Bb5 | Bb5 | A5 | A7',
      parts: {
        saz: [
          `>d3:12 eb3:2 f#3:2 | ~g3:4 f#3:4 ~d3:8 | >c3:12 d3:2 eb3:2 | ~g3:4 eb3:4 ~c3:8 | >bb2:12 d3:2 f3:2 | ~g3:4 f3:4 ~d3:8 | >a2:8 e3:8 | ~a3:12 _:4`,
          `>d3:6 d3:2 f#3:4 a3:4 | ~g3:6 f#3:2 ~d3:8 | >c3:6 c3:2 eb3:4 g3:4 | ~bb3:6 g3:2 ~c4:8 | >bb2:6 bb2:2 d3:4 f3:4 | ~g3:6 bb3:2 ~f3:8 | >a2:6 a2:2 e3:4 a3:4 | %~c#4:14 _:2`,
        ],
        clean: [
          '_:16 | _:4 *a4:4 *d5:8 | _:16 | _:4 *g4:4 *c5:8 | _:16 | _:4 *f4:4 *bb4:8 | *c#5:8 *e5:8 | *a4:8 g4:2 f4:2 e4:2 c#4:2',
          '*a4:8 *d5:8 | _:16 | *g4:8 *c5:8 | _:16 | *f4:8 *d5:8 | _:16 | *e5:8 *c#5:8 | a4 bb4 a4 g4 f4 g4 f4 e4 f4 e4 d4 e4 c#4:4',
        ],
        bass: `d2:6 d2:2 _:4 a1:4 | d2:6 a1:2 d2:8 | c2:6 c2:2 _:4 g1:4 | c2:6 g1:2 c2:8 | bb1:6 bb1:2 _:4 f1:4 | bb1:6 f1:2 bb1:8 | a1:6 a1:2 _:4 e1:4 | a1:2 a1:2 a1:2 a1:2 a1:2 a1:2 a1:2 a1:2`,
        drums: [
          'ship ship ship ship ship ship shipFill push',
          'ship ship ship shipFill ship ship ship push',
        ],
      },
    },
    rise: {
      chords: 'Cm | D5',
      parts: {
        saz: '>c4 eb4 g4 c4 eb4 g4 c4 eb4 >c5 g4 eb4 c5 g4 eb4 c5 g4 | *>d5:12 a4 bb4 c5 c#5',
        bass: 'c2:2 c2:2 c2:2 c2:2 c2:2 c2:2 c2:2 c2:2 | d2 d2 d2 d2 d2 d2 d2 d2 a1 a1 a1 a1 c2 c2 c#2 c#2',
        drums: 'fillB push',
      },
    },
    lastRiff: {
      chords: 'D5 | Eb D5 | D5 | Cm D5 | D5 | Eb D5 | Gm D5 | Cm D5',
      parts: {
        saz: `>d4 d4 d4 eb4 f#4:2 eb4 d4 >a4 a4 g4 f#4 g4 f#4 eb4 d4 | >eb4 eb4 eb4 f#4 g4 a4 g4 f#4 ~d4:6 _:2 |
           >a4 a4 bb4 a4 g4 g4 a4 g4 >f#4 f#4 g4 f#4 eb4 f#4 eb4 d4 | c4 c4 d4 eb4 f#4 g4 a4 bb4 >a4:4 d4:2 _:2 |
           >d4 d4 d4 eb4 f#4:2 eb4 d4 >d5 c5 bb4 a4 g4 f#4 eb4 d4 | >eb4 eb4 eb4 f#4 g4 a4 g4 f#4 ~d4:6 _:2 |
           >bb4 a4 bb4 c5 d5:2 c5 bb4 >a4 bb4 a4 g4 f#4 g4 f#4 eb4 | c4 d4 eb4 f#4 g4 f#4 eb4 c4 >d4:4 f#4 g4 a4 c5`,
        clean: `>d5:2 d5 eb5 f#5:2 eb5 d5 >a5:2 g5 f#5 g5 f#5 eb5 d5 | >eb5:2 eb5 f#5 g5:2 f#5 eb5 *d5:6 _:2 |
           >a5:2 bb5 a5 g5:2 a5 g5 >f#5:2 g5 f#5 eb5 f#5 eb5 d5 | c5:2 d5 eb5 f#5 g5 f#5 eb5 *>d5:6 _:2 |
           >d5:2 d5 eb5 f#5:2 eb5 d5 >a5:2 g5 f#5 g5 f#5 eb5 d5 | >eb5:2 eb5 f#5 g5:2 f#5 eb5 *d5:6 _:2 |
           >bb5:2 bb5 a5 g5:2 a5 bb5 >a5:2 bb5 a5 g5 f#5 eb5 d5 | c5:2 d5 eb5 f#5 g5 f#5 eb5 *>d5:8`,
        bass: `d2 d2 d2 d2 d2 d2 d2 d2 a1 a1 a1 a1 c2 c2 c2 c2 | eb2 eb2 eb2 eb2 bb1 bb1 bb1 bb1 d2 d2 d2 d2 a1 a1 c2 c2 |
           d2 d2 d2 d2 d2 d2 d2 d2 a1 a1 a1 a1 c2 c2 c2 c2 | c2 c2 c2 c2 g1 g1 c2 c2 d2 d2 d2 d2 a1 a1 c2 c2 |
           d2 d2 d2 d2 d2 d2 d2 d2 a1 a1 a1 a1 c2 c2 c2 c2 | eb2 eb2 eb2 eb2 bb1 bb1 bb1 bb1 d2 d2 d2 d2 a1 a1 c2 c2 |
           g1 g1 g1 g1 bb1 bb1 bb1 bb1 d2 d2 d2 d2 a1 a1 a1 a1 | c2 c2 c2 c2 g1 g1 c2 c2 d2 d2 d2 d2 a1 a1 c2 c2`,
        drums: 'race race race fillA race race race fillB',
      },
    },
    lastChorus: {
      chords: 'Gm | D | Cm7 | D | Gm Cm | F Bb | Gm D | D5',
      parts: {
        organ: `>bb4+bb5:4 a5:2 g5:2 a4+a5:6 g5:2 | f#5:4 g5:2 a5:2 d5:8 | >c5+c6:4 bb5:2 a5:2 bb4+bb5:6 a5:2 | g5:2 f#5:2 eb5:2 f#5:2 d5:8 |
           >d5+d6:4 c6:2 bb5:2 c5+c6:6 bb5:2 | a5:4 bb5:2 c6:2 bb4+bb5:8 | a5:2 bb5:2 a5:2 g5:2 f#5:4 eb5:4 | >d5:12 _:4`,
        saz: [
          `>bb4:4 a4:2 g4:2 ~a4:6 g4:2 | f#4:4 g4:2 a4:2 ~d4:8 | >c5:4 bb4:2 a4:2 ~bb4:6 a4:2 | g4:2 f#4:2 eb4:2 f#4:2 ~d4:8 |
           >d5:4 c5:2 bb4:2 ~c5:6 bb4:2 | a4:4 bb4:2 c5:2 ~bb4:8 | a4:2 bb4:2 a4:2 g4:2 f#4:4 eb4:4 | >d4 d4 eb4 f#4 g4 f#4 eb4 d4 c4 d4 eb4 f#4 g4 a4 bb4 c5`,
        ],
        stab: { comp: '..7...7...7...7.', low: 58, high: 74, count: 3, len: 0.25 },
        drone: { comp: '8.6787678.678767', low: 50, high: 67, count: 3, len: 0.22, strum: 5 },
        bass: `g1 g1 g1 g1 bb1 bb1 d2 d2 g1 g1 g1 g1 bb1 bb1 d2 d2 | d2 d2 d2 d2 a1 a1 a1 a1 d2 d2 d2 d2 c2 c2 a1 a1 | c2 c2 c2 c2 g1 g1 g1 g1 c2 c2 c2 c2 eb2 eb2 g1 g1 | d2 d2 d2 d2 a1 a1 a1 a1 d2 d2 d2 d2 a1 a1 d2 d2 |
           g1 g1 g1 g1 bb1 bb1 g1 g1 c2 c2 c2 c2 eb2 eb2 c2 c2 | f1 f1 f1 f1 a1 a1 c2 c2 bb1 bb1 bb1 bb1 d2 d2 bb1 bb1 | g1 g1 g1 g1 bb1 bb1 g1 g1 d2 d2 d2 d2 a1 a1 a1 a1 | d2 d2 d2 d2 a1 a1 a1 a1 d2 d2 c2 c2 a1 a1 c2 c2`,
        drums: 'race race race fillA race race race fillB',
      },
    },
    win: {
      chords: 'Gm Cm | F Bb | Eb Cm | D | D | D',
      slow: 0.9,
      parts: {
        organ:
          '>bb4+d5:4 eb5 d5 c5 bb4 c5+eb5:8 | a4+c5:4 d5 c5 bb4 a4 bb4+d5:8 | g4+bb4:4 eb5:4 c5+eb5:4 g5:4 | >f#4+a4+d5:3 >f#4+a4+d5:3 >f#4+a4+d5:2 >f#4+a4+d5:4 >f#4+a4+d5:4 | >f#4+a4+d5:16 | -:16',
        saz: '>d4:4 bb3:4 >eb4:4 g4:4 | >f4:4 a4:4 >d4:4 f4:4 | >g4 g4 a4 bb4 a4 g4 f#4 eb4 >c4 c4 d4 eb4 d4 eb4 f#4 g4 | >d4:3 >d4:3 >d4:2 >d4:4 >d4:4 | d4 d4 eb4 f#4 g4 a4 bb4 c5 *>d5:8 | -:16',
        bass: 'g1 g1 g1 g1 bb1 bb1 g1 g1 c2 c2 c2 c2 eb2 eb2 c2 c2 | f1 f1 f1 f1 a1 a1 c2 c2 bb1 bb1 bb1 bb1 d2 d2 bb1 bb1 | eb2 eb2 eb2 eb2 bb1 bb1 eb2 eb2 c2 c2 c2 c2 g1 g1 c2 c2 | d2:3 d2:3 d2:2 d2:4 d2:4 | d2:16 | -:16',
        drums: 'race race fillB shots hit none',
      },
    },
    podium: {
      chords: 'Cm | D5 | Eb | D5 | D5',
      slow: 0.85,
      parts: {
        clean:
          '>c5:2 bb4 a4 bb4:2 a4 g4 a4:2 g4 f#4 g4 f#4 eb4 f#4 | ~d4:8 a3:2 c4:2 d4:4 | g4:4 bb4:4 a4:2 g4:2 f#4:2 eb4:2 | *>d4:12 _:4 | _:8 (d4+a4:8',
        bass: 'c2:3 c2 _:2 g1:2 c2:2 eb2:2 g1:2 c2:2 | d2:3 d2 _:2 a1:2 d2:4 a1:2 c2:2 | eb2:4 bb1:4 eb2:4 bb1:4 | d2:16 | _:8 d1:8',
        drums: 'bazaar bazaar bazaar dust none',
      },
    },
    lost: {
      chords: 'Gm | Cm | D5 | D5',
      slow: 0.6,
      parts: {
        clean: '~bb4:6 a4:2 ~g4:8 | ~g4:6 f#4:2 ~eb4:8 | eb4:2 f#4:2 eb4:4 %~d4:7 _ | _:8 (a3+d4:8',
        bass: 'g1:12 _:4 | c2:12 _:4 | d2:12 _:4 | _:8 d2:8',
        drums: 'dust dust dust none',
      },
    },
    // After closing time: one saz, one drum under a blanket.
    calmVerse: {
      pace: 0.62,
      chords: 'D5 | D5 | Cm | D5 | D5 | Eb | Cm | D5',
      parts: {
        clean: [
          `(~a4:4 (a4 (bb4 (a4 (g4 (f#4:2 (g4:2 (~a4:4 | _:4 (a4 (bb4 (c5 (bb4 (a4:2 (g4:2 (~f#4:4 | (~g4:4 (g4 (a4 (g4 (f#4 (eb4:2 (f#4:2 (~g4:4 | _:4 (f#4 (g4 (f#4 (eb4 (~d4:8 |
           (~d5:4 (d5 (eb5 (d5 (c5 (bb4:2 (c5:2 (~d5:4 | _:4 (d5 (eb5 (d5 (c5 (bb4:2 (a4:2 (~g4:4 | (c5:2 (bb4 (a4 (bb4:2 (a4 (g4 (a4:2 (g4 (f#4 (g4 (f#4 (eb4 (f#4 | (~d4:12 _:4`,
        ],
        drone: { comp: '3.......2.......', low: 50, high: 60, count: 2, len: 2, strum: 14 },
        bass: '(d2:12 (a1:4 | (d2:16 | (c2:12 (g1:4 | (d2:16 | (d2:12 (a1:4 | (eb2:16 | (c2:12 (g1:4 | (d2:16',
        drums: 'calm',
      },
    },
    calmChorus: {
      pace: 0.62,
      chords: 'Gm | D | Cm7 | D | Gm Cm | F Bb | Gm D | D5',
      parts: {
        clean: [
          `(~bb4:4 (a4:2 (g4:2 (~a4:6 (g4:2 | (f#4:4 (g4:2 (a4:2 (~d4:8 | (~c5:4 (bb4:2 (a4:2 (~bb4:6 (a4:2 | (g4:2 (f#4:2 (eb4:2 (f#4:2 (~d4:8 |
           (~d5:4 (c5:2 (bb4:2 (~c5:6 (bb4:2 | (a4:4 (bb4:2 (c5:2 (~bb4:8 | (a4:2 (bb4:2 (a4:2 (g4:2 (~f#4:4 (~eb4:4 | (~d4:12 _:4`,
        ],
        drone: { roll: '0.1.2.1.0.1.2.1.', low: 50, high: 67, count: 3, v: 0.5, len: 0.8 },
        bass: '(g1:16 | (d2:16 | (c2:16 | (d2:16 | (g1:8 (c2:8 | (f1:8 (bb1:8 | (g1:8 (d2:8 | (d2:16',
        drums: 'calm',
      },
    },
  },
  forms: {
    calm: ['calmVerse', 'calmChorus', 'calmVerse'],
    grid: ['grid'],
    road: [
      'riff',
      'verse',
      'riff',
      'chorus',
      'dance',
      'verse',
      'solo',
      'chorus',
      'ship',
      'riff',
      'solo',
      'dance',
      'chorus',
      'ship',
    ],
    last: ['rise', 'lastRiff', 'lastChorus', 'lastRiff', 'lastChorus'],
    win: ['win'],
    podium: ['podium'],
    lost: ['lost'],
  },
}
