// Garden Quay. A courier whistles on the way along the water: old ska with the chords of a music
// hall. The first four bars carry one figure through three keys (g d b d, f# d# b d#), the next
// two say the same thing happy and then sad (e e g e c, eb eb g eb c). A bicycle bell answers.
export const quay = {
  id: 'quay',
  name: 'Doorstep Skank',
  bpm: 138,
  trim: -0.5,
  beats: 4,
  swing: 0.57,
  swing16: 0.54,
  lift: 2,
  land: ['kick', 'crash'],
  room: { kind: 'spring', seconds: 1.5 },
  // gain: loudness of its strongest stroke in dB, late and loose in milliseconds.
  players: {
    whistle: {
      voice: 'whistle',
      gain: -13.5,
      pan: 0.08,
      room: 0.16,
      part: 'lead',
      late: 8,
      loose: 9,
    },
    twang: {
      voice: 'twang',
      touch: [0.5, 0.85],
      gain: -10,
      pan: -0.22,
      room: 0.3,
      part: 'lead',
      late: 3,
      loose: 6,
    },
    reed: { voice: 'reed', gain: -15, pan: 0.18, room: 0.42, part: 'lead', late: 10, loose: 8 },
    organ: { voice: 'organ', gain: -11.5, pan: 0.34, room: 0.12, part: 'lead', late: 2, loose: 5 },
    bubble: { voice: 'organ', gain: -15, pan: 0.42, room: 0.05, part: 'spark', loose: 4 },
    chop: { voice: 'chop', gain: -12.5, pan: -0.4, room: 0.12, part: 'comp', late: 2, loose: 4 },
    bass: { voice: 'upright', gain: -7, pan: 0, room: 0.02, part: 'bass', late: 5, loose: 5 },
    kick: { voice: 'kick', drum: 1, gain: -9, pan: 0, room: 0.03, part: 'beat', loose: 3 },
    rim: { voice: 'rim', drum: 1, gain: -10.5, pan: 0.1, room: 0.2, part: 'beat', loose: 3 },
    snare: { voice: 'snare', drum: 1, gain: -8, pan: 0.06, room: 0.1, part: 'beat', loose: 4 },
    hat: {
      voice: 'hat',
      drum: 1,
      gain: -12,
      pan: 0.26,
      room: 0.02,
      part: 'top',
      late: -2,
      loose: 4,
    },
    foot: { voice: 'foot', drum: 1, gain: -12, pan: 0.26, room: 0.02, part: 'top', loose: 4 },
    ride: { voice: 'ride', drum: 1, gain: -15, pan: -0.3, room: 0.03, part: 'top', loose: 4 },
    crash: { voice: 'crash', drum: 1, gain: -9.5, pan: -0.25, room: 0.05, part: 'beat', loose: 3 },
    tomA: {
      voice: 'tom',
      m: 57,
      drum: 1,
      gain: -12,
      pan: 0.25,
      room: 0.14,
      part: 'beat',
      loose: 5,
    },
    tomB: {
      voice: 'tom',
      m: 50,
      drum: 1,
      gain: -13.5,
      pan: -0.05,
      room: 0.14,
      part: 'beat',
      loose: 5,
    },
    tomC: {
      voice: 'tom',
      m: 43,
      drum: 1,
      gain: -13,
      pan: -0.32,
      room: 0.1,
      part: 'beat',
      loose: 5,
    },
    tamb: { voice: 'tamb', drum: 1, gain: -10.5, pan: 0.5, room: 0.08, part: 'spark', loose: 6 },
    clap: { voice: 'clap', drum: 1, gain: -14, pan: -0.5, room: 0.16, part: 'spark', loose: 9 },
    bell: {
      voice: 'bell',
      m: 86,
      drum: 1,
      gain: -16,
      pan: 0.55,
      room: 0.2,
      part: 'comp',
      loose: 7,
    },
  },
  drums: {
    one: {
      kick: '....8.......8...',
      rim: '....8.......7...',
      hat: '3.6.3.7.3.6.3.7.|3.6.3.7.3.6.3.72',
    },
    turn: {
      kick: '....8.......8.5.',
      rim: '....8.......7..5',
      hat: '3.6.3.7.3.6.5...',
      tomA: '..............6.',
    },
    fill: {
      kick: '....8.....6.....',
      snare: '....7..3.7......',
      tomA: '...........7....',
      tomB: '............8.6.',
      tomC: '...............8',
    },
    full: {
      kick: '7...8...7...8...',
      snare: '....8.......8...|....8..2....8..3',
      hat: '4.7.4.7.4.7.4.7.',
      tamb: '3.5.7.5.3.5.7.5.',
    },
    crash: {
      crash: '7...............',
      kick: '8...8...7...8...',
      snare: '....8.......8...',
      hat: '..7.4.7.4.7.4.7.',
      tamb: '3.5.7.5.3.5.7.5.',
    },
    roll: { kick: '8...8...8...8...', snare: '4.4.5.5.6.667789', tamb: '3.5.7.5.3.5.7.7.' },
    tumble: {
      kick: '7...7.....8.....',
      snare: '..8..88.........',
      tomA: '........88......',
      tomB: '..........87.7..',
      tomC: '..............89',
    },
    stop: {
      kick: '8...............',
      rim: '8...............',
      bell: '..........66....|................',
    },
    stopfill: { kick: '8...........6.8.', rim: '8...............', snare: '........5.6.7889' },
    dub: {
      kick: '........8.......',
      rim: '........8.......',
      hat: '3.6.3.6.3.6.3.62|3.6.3.6.3.6236..',
    },
    dubfill: {
      kick: '........8.......',
      rim: '........8....4.6',
      hat: '3.6.3.6.........',
      tomB: '..........6.....',
      tomC: '............7...',
    },
    clap: {
      kick: '....7.......7...',
      clap: '....7.......7...',
      rim: '..........4..4..|................',
      hat: '..5...5...5...5.',
    },
    ticks: { foot: '....5.......5...' },
    pickup: { foot: '....5...........', rim: '........6...6.6.', snare: '..............46' },
    step: {
      crash: '6...............|................',
      kick: '8...8...8...8...',
      snare: '....9.......9..4|....9..3....9...',
      ride: '6.4.7.4.6.4.7.4.',
      tamb: '5.4.7.4.5.4.7.4.',
      clap: '....6.......6...',
    },
    hits: { crash: '7...............', kick: '8...8.8.8...8...', snare: '8...8.8.8...8...' },
    bits: {
      kick: '....9...9.......',
      snare: '....9...9.......',
      crash: '........9.......',
      bell: '..............77',
    },
    quiet: { kick: '................' },
    tock: { rim: '....6...........' },
    last: { crash: '5...............', kick: '7...............' },
    soft: { rim: '....4.......4...', hat: '..3...3...3...3.' },
    softB: { rim: '....4.......4..2', hat: '..3...3...3..23.', tomC: '..............3.' },
  },
  sections: {
    grid: {
      chords: 'G6 | E7 | Am7 | D7',
      parts: {
        chop: {
          comp: '..5...5...5...5.|..5...5...6...6.',
          low: 55,
          high: 72,
          count: 3,
          len: 0.3,
          strum: 7,
        },
        bass: '_:8 | _:4 e1:2 g#1:2 | a1:2 c2:2 e2:2 c2:2 | d2:2 c2:2 a1:2 f#1:2',
        whistle: '_:8 | _:8 | _:8 | _:4 _ d5 e5 f#5',
        drums: 'ticks ticks one pickup',
      },
    },
    verse: {
      chords: 'G | B7 | Em | G7/F | C | Cm | G E7 | A7 D7',
      parts: {
        whistle: [
          `g5:3 d5 b4:2 d5:2 | f#5:3 d#5 b4:2 d#5:2 | e5 f#5 g5 a5 b5:3 g5 | f5:3 d5 ~b4:4 |
           /e5:2 e5 g5 e5:2 c5:2 | eb5:2 eb5 g5 eb5:2 c5:2 | d5:2 b4 d5 /g#5:2 e5:2 | c#5 e5 a5 g5 ~f#5:4`,
          `g5:2 d5 b4 _ d5 g5 a5 | f#5:2 d#5 b4 _ d#5 f#5 g5 | e5 f#5 g5 a5 /b5:4 | a5 g5 f5 d5 ~b4:4 |
           /e5:2 e5 g5 a5:2 g5 e5 | eb5:2 eb5 g5 a5:2 g5 eb5 | d5:2 g5:2 g#5 b5 e5:2 | c#5 e5 g5 a5 ~f#5:4`,
        ],
        chop: { comp: '..7...7...7...7.', low: 57, high: 74, count: 3, len: 0.26, strum: 6 },
        bass: [
          `g1:2 b1:2 d2:2 b1:2 | b1:2 d#2:2 f#2:2 d#2:2 | e2:2 g2:2 b2:2 g2:2 | f2:2 d2:2 b1:2 g1:2 |
           c2:2 e2:2 g2:2 e2:2 | c2:2 eb2:2 g2:2 eb2:2 | d2:2 b1:2 e2:2 g#1:2 | a1:2 c#2:2 d2:2 f#1:2`,
          `g1:2 d2:2 b1:2 g1:2 | b1:2 f#2:2 d#2:2 b1:2 | e2:3 e2 b1:2 g1:2 | f1:2 g1:2 b1:2 d2:2 |
           c2:2 g1:2 e2:2 g2:2 | c2:2 g2:2 eb2:2 c2:2 | b1:2 d2:2 e2:2 b1:2 | a1:2 e2:2 d2:2 a1:2`,
        ],
        drums: ['one one one turn one one one fill', 'one turn one one one one turn fill'],
      },
    },
    answer: {
      chords: 'G | B7 | Em | G7/F | C | Cm | G D7 | G',
      parts: {
        whistle: [
          `g5:2 a5 g5 d5 b4 d5:2 | f#5:2 g5 f#5 d#5 b4 d#5:2 | e5 f#5 g5 a5 b5 d6 b5 g5 | f5:3 d5 b4:2 g4:2 |
           /e5:2 e5 g5 a5:2 g5 e5 | eb5:2 eb5 g5 a5:2 g5 eb5 | d5:2 g5 b5 a5:2 f#5:2 | ~g5:5 _:3`,
          `_ d5 g5:2 b5 a5 g5 d5 | _ d#5 f#5:2 a5 g5 f#5 d#5 | _ e5 g5:2 b5 d6 b5 g5 | f5 e5 d5 c5 b4:4 |
           /e5 g5 e5 g5 a5:2 g5 e5 | eb5 g5 eb5 g5 a5:2 g5 eb5 | d5 g5 b5 d6 c6 a5 f#5 a5 | ~g5:5 _:3`,
        ],
        twang: [null, `_:8 | _:8 | _:4 g3 b3 e4 g4 | f4:4 _:4 | _:8 | _:8 | _:8 | _:4 g3 a3 b3 d4`],
        chop: { comp: '..7...7...7...7.', low: 57, high: 74, count: 3, len: 0.26, strum: 6 },
        bubble: {
          comp: '..53..53..53..53',
          low: 67,
          high: 82,
          count: 2,
          len: 0.14,
          skipRoot: true,
        },
        bass: `g1:2 g2 f#2 e2:2 d2:2 | b1:2 c2 c#2 d#2:2 b1:2 | e2:2 b1:2 e2:2 f#2:2 | g2:2 f2:2 d2:2 b1:2 |
           c2:2 g1:2 a1:2 b1:2 | c2:2 g1:2 eb2:2 d2:2 | b1:2 g1:2 a1:2 d2:2 | g1:2 d2:2 g1:2 _:2`,
        drums: ['one one turn one one one one tumble', 'full full full turn full full full tumble'],
      },
    },
    // The band stops on the first beat, the tune walks on alone.
    stop: {
      chords: 'Am7 | B7 | Em A7 | D7',
      parts: {
        whistle: [
          'c5 e5 a5:2 g5 e5 c5:2 | b4 d#5 f#5:2 a5:2 f#5:2 | g5:2 e5:2 g5 e5 c#5:2 | d5 e5 f#5 g5 a5 b5 c6 a5',
          'a5:2 e5 c5 _ c5 e5 a5 | f#5:2 d#5 b4 _ b4 d#5 f#5 | e5 g5 b5 g5 e5 c#5 e5:2 | f#5 e5 f#5 a5 c6:2 a5:2',
        ],
        chop: {
          comp: '8...............|8...............|8.......8.......|8...8...8...8...',
          low: 57,
          high: 74,
          count: 4,
          len: 0.3,
          strum: 9,
        },
        bass: 'a1:2 _:6 | b1:2 _:6 | e2:2 _:2 a1:2 _:2 | d2:2 _:2 d2:2 f#2 a2',
        drums: 'stop stop stop stopfill',
      },
    },
    chorus: {
      chords: `C | C#dim | G/D | E7 | Am7 | D7 | G | G7 | C | C#dim | G/D | E7 | A7 | D7 | G C | G D7`,
      parts: {
        twang: [
          `>g4:5 a4 g4:2 | g4:3 e4 ~c#4:4 | >d4:5 e4 d4:2 | d4:3 b3 ~g#3:4 |
           c4:3 b3 c4:2 e4:2 | f#4:3 e4 d4:2 c4:2 | b3:2 d4 b3 g3:4 | _:2 g3 a3 b3:2 d4 f4 |
           >e4:2 g4:3 a4 g4:2 | g4:2 bb4:3 g4 e4:2 | >b4:5 a4 g4:2 | g#4:3 b4 ~e4:4 |
           a4:3 g4 e4:2 c#4:2 | f#4 a4 f#4 d4 c4:2 a3:2 | b3:2 d4 g4 e4:2 c4:2 | b3:2 g3:2 _:4`,
          `>g4:3 a4 g4 e4 g4:2 | g4 bb4 g4 e4 ~c#4:4 | >d4:3 e4 d4 b3 d4:2 | d4 e4 d4 b3 ~g#3:4 |
           c4 b3 c4 d4 e4:2 a4:2 | f#4 g4 f#4 e4 d4 c4 a3:2 | b3 c4 d4 b3 /g3:4 | _ d4 b3 g3 a3 b3 d4 f4 |
           >e4+g4:2 g4+c5:3 a4 e4+g4:2 | e4+g4:2 g4+bb4:3 g4 c#4+e4:2 | >g4+b4:5 a4 d4+g4:2 | g#4:3 b4 ~g#4+e5:4 |
           a4 b4 a4 g4 e4:2 c#4:2 | d4 f#4 a4 c5 a4:2 f#4:2 | g4 b4 g4 d4 e4:2 c4:2 | d4:2 c4 a3 f#3:4`,
        ],
        whistle: [
          `_:8 | _:8 | _:8 | _:8 | _:8 | _:8 | _:8 | _:8 |
           e5:2 g5:3 a5 g5:2 | g5:2 bb5:3 g5 e5:2 | ~b5:5 a5 g5:2 | g#5:3 b5 e5:4 |
           a5:3 g5 e5:2 c#5:2 | f#5 a5 f#5 d5 c5:2 a4:2 | b4:2 d5 g5 e5:2 c5:2 | b4:2 g4:2 _:4`,
          `_:6 g5 a5 | bb5:3 g5 e5:4 | _:6 d5 e5 | g#5:3 e5 b4:4 | _:8 | _:4 a5 f#5 d5:2 | _:8 | _:6 b4 d5 |
           e5:2 g5:3 a5 g5:2 | g5:2 bb5:3 g5 e5:2 | ~b5:5 a5 g5:2 | g#5:3 b5 e5:4 |
           a5:3 g5 e5:2 c#5:2 | f#5 a5 f#5 d5 c5:2 a4:2 | b4:2 d5 g5 e5:2 c5:2 | b4:2 g4:2 _:4`,
        ],
        chop: { comp: '..8...8...8...8.', low: 59, high: 76, count: 3, len: 0.26, strum: 6 },
        bubble: {
          comp: '..63..63..63..63',
          low: 67,
          high: 82,
          count: 2,
          len: 0.14,
          skipRoot: true,
        },
        bass: `c2:2 e2:2 g2:2 e2:2 | c#2:2 e2:2 g2:2 bb2:2 | d2:2 g2:2 b2:2 g2:2 | e2:2 d2:2 b1:2 g#1:2 |
           a1:2 c2:2 e2:2 c2:2 | d2:2 f#2:2 a2:2 f#2:2 | g2:2 d2:2 b1:2 d2:2 | g1:2 a1:2 b1:2 f2 b1 |
           c2:2 g2:2 e2:2 c2:2 | c#2:2 g2:2 e2:2 c#2:2 | d2:2 b1:2 g1:2 b1:2 | e2:2 g#2:2 b2:2 g#2:2 |
           a2:2 g2:2 e2:2 c#2:2 | d2:2 c2:2 a1:2 f#1:2 | g1:2 b1:2 c2:2 e2:2 | d2:2 b1:2 d2:2 d2 f#1`,
        drums:
          'crash full full turn full full full tumble crash full full turn full full full fill',
      },
    },
    // Eight bars for the feet: bass, claps and the bell.
    walk: {
      chords: 'G6 | G6 | Em7 | Em7 | Am7 | D7 | Bm7 E7 | A7 D7',
      parts: {
        bass: `g1 _ g1 b1 d2 e2 _ d2 | b1 d2 _ g2 f#2 e2 d2 b1 | e1 _ e1 g1 b1 d2 _ b1 | e2 d2 b1 a1 g1 _ e1:2 |
           a1 _ a1 c2 e2 g2 _ e2 | d2 _ f#2 a2 c3 a2 f#2 d2 | b1:2 d2 f#2 e2:2 g#1 b1 | a1 c#2 e2 g2 f#2 d2 a1 f#1`,
        organ: '_:8 | _:6 d5 b4 | _:8 | _:6 e5 b4 | _:8 | _:6 f#5 a5 | _:8 | _:8',
        chop: { comp: '......5.......5.', low: 57, high: 74, count: 3, len: 0.22, strum: 6 },
        drums: 'clap clap clap clap clap clap clap stopfill',
      },
    },
    // Night falls on the quay for a moment: half the beat, a mouth organ, long springs.
    dub: {
      chords: 'Em | Em | Am7 | Em | Cmaj7 | B7 | Em | D7',
      parts: {
        reed: [
          `b4:2 e5:2 ~g5:3 f#5 | ~e5:6 _:2 | a4:2 c5:2 ~e5:3 d5 | ~b4:6 _:2 |
           c5:2 e5:2 g5:2 a5:2 | ~f#5:3 d#5 b4:4 | e5:3 g5 f#5:2 e5:2 | d5:2 f#5:2 a5:4`,
          `_:2 b5 a5 g5:2 e5:2 | ~b4:5 _:3 | _:2 a5 g5 e5:2 c5:2 | ~b4:5 _:3 |
           e5 g5 b5:3 a5 g5:2 | ~f#5:4 d#5 f#5 b5:2 | ~e5:6 _:2 | f#5 e5 d5 f#5 ~a5:4`,
        ],
        chop: {
          comp: '......7.......5.|......7.........',
          low: 55,
          high: 72,
          count: 3,
          len: 0.3,
          strum: 8,
        },
        bass: `e1:3 e1 g1:2 b1:2 | e1 _ e2 d2 b1:2 g1:2 | a1:3 a1 c2:2 e2:2 | e1 _ e2 d2 b1:2 g1:2 |
           c2:3 c2 e2:2 g2:2 | b1:3 b1 d#2:2 f#2:2 | e1:3 e1 g1:2 b1:2 | d2:2 c2:2 a1:2 f#1:2`,
        drums: 'dub dub dub dubfill dub dub dub fill',
      },
    },
    solo: {
      chords: 'G | B7 | Em | G7/F | C | Cm | G E7 | A7 D7',
      parts: {
        organ: `b5:2 g5 b5 _ b5 a5 g5 | a5:2 f#5 a5 _ a5 f#5 d#5 | g5 e5 g5 b5 _ b5 a5 g5 | f5 g5 f5 d5 b4:2 _ b4 |
           c5 d5 e5 g5 _ g5 e5:2 | c5 d5 eb5 g5 _ g5 eb5:2 | d5 g5 b5 g5 g#5 b5 e5:2 | a5 g5 e5 c#5 d5 f#5 a5 c6`,
        chop: { comp: '..7...7...7...7.', low: 57, high: 74, count: 3, len: 0.26, strum: 6 },
        bass: `g1:2 b1:2 d2:2 e2:2 | d#2:2 b1:2 f#1:2 b1:2 | e2:2 d2:2 b1:2 g1:2 | f1:2 g1:2 b1:2 d2:2 |
           e2:2 c2:2 g1:2 e1:2 | eb2:2 c2:2 g1:2 c2:2 | d2:2 b1:2 g#1:2 e1:2 | a1:2 c#2:2 d2:2 f#2:2`,
        drums: 'full full full turn full full full tumble',
      },
    },
    // Two bars that climb into the last lap. The chords already stand in the new key.
    rise: {
      chords: 'D7 | D7',
      parts: {
        twang: 'd4 d4 e4 e4 f#4 f#4 g4 g4 | a4 a4 b4 b4 c5 c5 >d5:2',
        organ: 'a4:8 | c5:4 d5:4',
        bass: 'd1:2 d1:2 d2:2 d2:2 | d1 d1 d1 d1 d2 d2 d2 f#2',
        chop: {
          comp: '8...8...8...8...|8.8.8.8.8.8.8.8.',
          low: 57,
          high: 74,
          count: 3,
          len: 0.24,
          strum: 5,
        },
        drums: 'roll roll',
      },
    },
    lastVerse: {
      chords: 'G | B7 | Em | G7/F | C | Cm | G D7 | G D7',
      parts: {
        whistle: [
          `g5:2 a5 g5 d5 b4 d5:2 | f#5:2 g5 f#5 d#5 b4 d#5:2 | e5 f#5 g5 a5 b5 d6 b5 g5 | f5:3 d5 b4:2 g4:2 |
           /e5:2 e5 g5 a5:2 g5 e5 | eb5:2 eb5 g5 a5:2 g5 eb5 | d5:2 g5 b5 a5:2 f#5:2 | g5:3 _ a5 b5 c6 a5`,
          `g5 a5 b5 g5 d5 b4 d5:2 | f#5 g5 a5 f#5 d#5 b4 d#5:2 | e5 g5 b5 g5 b5 d6 b5 g5 | f5 g5 f5 d5 b4:2 g4:2 |
           /e5 g5 e5 g5 c6:2 a5 g5 | eb5 g5 eb5 g5 c6:2 a5 g5 | b5:2 g5 d5 c6 a5 f#5 a5 | g5:3 _ a5 b5 c6 a5`,
        ],
        organ: `b4+d5:3 _ d5:2 _:2 | a4+d#5:3 _ d#5:2 _:2 | b4+e5:3 _ g5:2 _:2 | b4+f5:4 _:4 |
           c5+e5:3 _ e5:2 _:2 | c5+eb5:3 _ eb5:2 _:2 | b4+d5:4 a4+c5:4 | b4+d5:3 _ c5+f#5:4`,
        chop: { comp: '..8...8...8...8.', low: 57, high: 74, count: 3, len: 0.24, strum: 5 },
        bubble: {
          comp: '..63..63..63..63',
          low: 67,
          high: 82,
          count: 2,
          len: 0.14,
          skipRoot: true,
        },
        bass: `g1 g1 b1 b1 d2 d2 b1 b1 | b1 b1 d#2 d#2 f#2 f#2 d#2 d#2 | e2 e2 g2 g2 b2 b2 g2 g2 | f2 f2 d2 d2 b1 b1 g1 g1 |
           c2 c2 e2 e2 g2 g2 e2 e2 | c2 c2 eb2 eb2 g2 g2 eb2 eb2 | d2 d2 b1 b1 a1 a1 d2 d2 | g1 g1 b1 b1 d2 d2 a1 f#1`,
        drums: 'step step step step step step step tumble',
      },
    },
    lastChorus: {
      chords: `C | C#dim | G/D | E7 | A7 | D7 | G C | G D7`,
      parts: {
        twang: [
          `>e4+g4:2 g4+c5:3 a4 e4+g4:2 | e4+g4:2 g4+bb4:3 g4 c#4+e4:2 | >g4+b4:5 a4 d4+g4:2 | g#4:3 b4 ~g#4+e5:4 |
           a4 b4 a4 g4 e4:2 c#4:2 | d4 f#4 a4 c5 a4:2 f#4:2 | g4 b4 g4 d4 e4:2 c4:2 | d4:2 b3 g3 a3 c4 d4 f#4`,
          `>g4:3 a4 g4:2 c5:2 | bb4:3 g4 e4:2 g4:2 | >d5:5 b4 g4:2 | b4:3 g#4 ~e4:4 |
           c#5 b4 a4 g4 e4:2 g4:2 | f#4 a4 c5 a4 f#4:2 d4:2 | g4:2 b4 g4 c5:2 a4:2 | b4:2 g4:2 a4 c5 a4 f#4`,
        ],
        whistle: `g5:5 a5 g5:2 | g5:2 bb5:3 g5 e5:2 | ~b5:5 a5 g5:2 | g#5:3 b5 e5:4 |
           a5:3 g5 e5:2 c#5:2 | f#5 a5 f#5 d5 c5:2 a4:2 | b4:2 d5 g5 e5:2 c5:2 | b4:2 d5:2 c5 e5 f#5 a5`,
        chop: { comp: '..8...8...8...8.', low: 59, high: 76, count: 3, len: 0.24, strum: 5 },
        bubble: {
          comp: '.363.363.363.363',
          low: 67,
          high: 82,
          count: 2,
          len: 0.12,
          skipRoot: true,
        },
        bass: `c2 c2 e2 e2 g2 g2 e2 e2 | c#2 c#2 e2 e2 g2 g2 bb2 bb2 | d2 d2 g2 g2 b2 b2 g2 g2 | e2 e2 g#2 g#2 b2 b2 g#2 e2 |
           a2 a2 g2 g2 e2 e2 c#2 c#2 | d2 d2 c2 c2 a1 a1 f#1 f#1 | g1 g1 b1 b1 c2 c2 e2 e2 | d2 d2 b1 b1 d2 d2 a1 f#1`,
        drums: 'step step step step step step step tumble',
      },
    },
    win: {
      chords: 'C C#dim | G/D E7 | A7 D7 | G C | D7 G | G69',
      slow: 0.86,
      parts: {
        whistle: `g5:2 e5:2 g5:2 bb5:2 | b5:2 d6:2 b5:2 g#5:2 | a5 b5 c#6 a5 f#5 d5 e5 f#5 | >g5:2 d5 d5 e5:2 d5:2 |
           _:2 >f#5:2 >g5:4 | _:8`,
        twang: `e4:2 g4:2 e4:2 g4:2 | g4:2 b4:2 g#4:2 b4:2 | c#4 d4 e4 g4 f#4 d4 e4 f#4 | >g4:2 d4 d4 e4:2 d4:2 |
           _:2 >c4+f#4:2 >b3+g4:4 | -:8`,
        chop: {
          comp: '..8...8...8...8.|..8...8...8...8.|..8...8...8...8.|8...8...8...8...|....8...8.......|................',
          low: 59,
          high: 76,
          count: 4,
          len: 0.3,
          strum: 8,
        },
        bass: `c2:2 e2:2 c#2:2 e2:2 | d2:2 b1:2 e2:2 g#1:2 | a1:2 c#2:2 d2:2 f#2:2 | g2:2 d2:2 e2:2 d2:2 | _:2 d2:2 g1:4 | -:8`,
        drums: 'step step tumble hits bits quiet',
      },
    },
    podium: {
      chords: 'C Cm | G E7 | A7 D7 | G6 | G6',
      slow: 0.84,
      parts: {
        whistle: 'e5:2 g5:2 eb5:2 g5:2 | d5:3 b4 g#4:4 | a4:2 c#5:2 c5:2 f#4:2 | ~g4:6 _:2 | _:8',
        chop: {
          comp: '..7...7...7...7.|..7...7...7...7.|..7...7...6.....|6...............|................',
          low: 57,
          high: 74,
          count: 4,
          len: 0.5,
          strum: 14,
        },
        bass: 'c2:2 g1:2 c2:2 eb2:2 | d2:2 b1:2 e2:2 g#1:2 | a1:2 c#2:2 d2:2 d1:2 | g1:8 | -:8',
        drums: 'one one fill last quiet',
      },
    },
    lost: {
      chords: 'Cm | G/B | C#dim | D7sus4 | G5',
      slow: 0.62,
      parts: {
        reed: 'eb5:3 d5 c5:4 | b4:3 a4 g4:4 | \\bb4:3 g4 e4:4 | ~%d4:7 _ | _:8',
        chop: {
          comp: '..5...5...5...5.|..5...5...5...5.|..4.......4.....|4...............|................',
          low: 55,
          high: 72,
          count: 3,
          len: 0.4,
          strum: 16,
        },
        bass: 'c2:2 g1:2 c2:2 g1:2 | b1:2 g1:2 b1:2 g1:2 | c#2:4 g1:4 | d2:4 d1:4 | _:2 g1:2 _:4',
        drums: 'one one soft quiet tock',
      },
    },
    // The same tunes for the menu: one guitar, the bass and a whistle at an open window.
    calmVerse: {
      pace: 0.64,
      chords: 'G6 | B7 | Em7 | G7/F | Cmaj7 | Cm6 | G E7 | A7 D7',
      parts: {
        whistle: [
          `(g5:3 (d5 (b4:2 (d5:2 | (f#5:3 (d#5 (b4:2 (d#5:2 | (e5 (f#5 (g5 (a5 (~b5:4 | (f5:3 (d5 (~b4:4 |
           /(e5:2 (e5 (g5 (e5:2 (c5:2 | (eb5:2 (eb5 (g5 (eb5:2 (c5:2 | (d5:2 (b4 (d5 (g#5:2 (e5:2 | (c#5 (e5 (a5 (g5 (~f#5:4`,
          null,
          `(~g5:6 _:2 | _:2 (d#5 (f#5 (~b5:4 | _:8 | (f5:2 (d5:2 (~b4:4 | (e5:3 (g5 (~e5:4 | (eb5:3 (g5 (~eb5:4 | _:2 (d5 (b4 (g#4:4 | (a4 (c#5 (e5 (g5 (~f#5:4`,
        ],
        twang: [
          null,
          `(b3 (d4 (g4:3 _ (d4:2 | (b3 (d#4 (f#4:3 _ (a4:2 | (g4:3 (e4 (b3:4 | (f4 (d4 (b3:2 _:4 |
           (e4:3 (g4 (e4:2 (c4:2 | (eb4:3 (g4 (eb4:2 (c4:2 | (d4:2 (b3:2 (g#3:2 (e4:2 | (c#4 (e4 (g4:2 (~f#4:4`,
          null,
        ],
        chop: {
          comp: '4.....3...4...3.|4.....3...4..23.',
          low: 55,
          high: 71,
          count: 4,
          len: 0.9,
          strum: 22,
        },
        bass: `(g1:6 (d2:2 | (b1:6 (f#1:2 | (e1:6 (b1:2 | (f1:4 (g1:4 | (c2:6 (g1:2 | (c2:4 (eb2:4 | (d2:4 (e2:4 | (a1:4 (d2:4`,
        drums: 'soft soft soft softB soft soft soft softB',
      },
    },
    calmChorus: {
      pace: 0.64,
      chords: 'Cmaj7 | C#dim | G/D | E7 | Am7 | D7 | G6 | G7',
      parts: {
        twang: [
          `(g4:5 (a4 (g4:2 | (g4:3 (e4 (~c#4:4 | (d4:5 (e4 (d4:2 | (d4:3 (b3 (~g#3:4 |
           (c4:3 (b3 (c4:2 (e4:2 | (f#4:3 (e4 (d4:2 (c4:2 | (b3:2 (d4 (b3 (~g3:4 | _:8`,
          null,
        ],
        reed: [
          null,
          `_:2 (e5 (g5 (~e5:4 | (~g5:4 (e5:2 (c#5:2 | (~d5:6 (b4:2 | (~g#4:6 _:2 | (c5:2 (e5:2 (~a5:4 | (f#5:3 (e5 (~c5:4 | (~b4:6 _:2 | _:8`,
        ],
        chop: {
          comp: '4.....3...4...3.|4.....3...4..23.',
          low: 55,
          high: 71,
          count: 4,
          len: 0.9,
          strum: 22,
        },
        bass: `(c2:6 (g1:2 | (c#2:6 (g1:2 | (d2:6 (b1:2 | (e2:4 (g#1:4 | (a1:6 (e1:2 | (d2:4 (f#1:4 | (g1:6 (d2:2 | (g1:4 (b1:4`,
        drums: 'soft soft soft softB soft soft soft softB',
      },
    },
  },
  forms: {
    calm: ['calmVerse', 'calmVerse', 'calmChorus', 'calmVerse', 'calmChorus'],
    grid: ['grid'],
    road: [
      'verse',
      'answer',
      'stop',
      'chorus',
      'walk',
      'dub',
      'solo',
      'verse',
      'answer',
      'stop',
      'chorus',
      'dub',
      'walk',
    ],
    last: ['rise', 'lastVerse', 'lastChorus', 'lastVerse', 'lastChorus'],
    win: ['win'],
    podium: ['podium'],
    lost: ['lost'],
  },
}
