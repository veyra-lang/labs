// What the engines of the garage are made of: cylinders, pipes, sizes.
// `spec` turns a build into numbers for motors.vey.

import { V_BANKS } from './vbanks.mjs'

const turn = 1 / 720
// One firing every 180 degrees, in the order 1-3-4-2.
const FOUR = { fire: [0, 540, 180, 360], bank: [0, 0, 0, 0] }
// Straight six, 1-5-3-6-2-4.
const SIX = { fire: [0, 480, 240, 600, 120, 360], bank: [0, 0, 0, 0, 0, 0] }
// A V8 with a cross-plane crank, 1-8-4-3-6-5-7-2. All eight fire evenly, but
// each side does not: 270, 180, 90, 180 degrees. That is where the burble is.
const EIGHT = {
  fire: [0, 630, 270, 180, 450, 360, 540, 90],
  bank: [0, 1, 0, 1, 0, 1, 0, 1],
}

// Lengths in metres, times in milliseconds, revs per minute.
export const ENGINES = {
  electric: {
    electric: true,
    idle: 0,
    top: 9200,
    tops: [1],
    ratio: 9,
    coils: 0.2,
    teeth: 0.136,
    hiss: 0.064,
    bass: 0.9,
    // The shell of the rover: a plastic box on a frame.
    rings: [
      [128, 6, 0.22],
      [214, 5, 0.22],
      [430, 4, 0.24],
      [705, 3, 0.3],
      [1240, 2, 0.34],
      [2050, 1.3, 0.3],
    ],
    level: [0.16, 0.16, 0.156, 0.15],
    stages: [
      {},
      { coils: 0.22, teeth: 0.15, ratio: 9.6 },
      { coils: 0.24, teeth: 0.18, ratio: 10.4, hiss: 0.08 },
      { coils: 0.28, teeth: 0.21, ratio: 11.6, hiss: 0.1 },
    ],
  },
  petrol: {
    ...FOUR,
    idle: 1450,
    top: 12400,
    tops: [0.3, 0.52, 0.76, 1],
    launch: 0.5,
    up: 0.16,
    down: 0.34,
    shift: 0.09,
    header: [0.36, 0.345, 0.35, 0.37],
    opens: 0.185,
    soft: 1.5,
    edge: 0.32,
    sharp: 0.05,
    push: 0.62,
    rough: 0.13,
    even: 0.035,
    late: 0.004,
    skip: 0.01,
    join: 1.5,
    box: 5,
    pack: 0.55,
    mouth: 0.72,
    steep: 3,
    hiss: 0.36,
    aside: 0,
    exhaust: 2.2,
    thin: 520,
    quiet: 7.5,
    intake: 2.1,
    block: 0.5,
    tick: 0.6,
    knock: 0.02,
    whine: 0.02,
    whineAt: 21.3,
    pops: 0.05,
    lope: 0.02,
    bass: 0.8,
    hard: 0.8,
    pipes: [0.6, 0.26, 0.5, 0.21],
    twin: 0.01,
    rings: [
      [620, 6, 0.5],
      [1180, 5, 0.6],
      [1930, 4, 0.6],
      [2850, 3, 0.35],
      [4100, 2, 0.4],
      [5900, 1.5, 0.25],
    ],
    level: [0.6, 0.56, 0.55, 0.48],
    stages: [
      {},
      { intake: 2.5, throat: 0.17, hiss: 0.6, pops: 0.08 },
      {
        rough: 0.24,
        skip: 0.06,
        lope: 0.05,
        box: 3.4,
        pack: 0.36,
        intake: 2.1,
        throat: 0.16,
        pops: 0.14,
        idle: 1700,
        steep: 5,
      },
      {
        rough: 0.26,
        skip: 0.07,
        lope: 0.055,
        box: 1.7,
        pack: 0.12,
        intake: 3,
        throat: 0.13,
        pops: 0.24,
        idle: 1800,
        steep: 8,
        bass: 0.85,
        top: 12900,
      },
    ],
  },
  diesel: {
    ...SIX,
    idle: 640,
    top: 3300,
    tops: [0.4, 0.7, 1],
    launch: 0.5,
    up: 0.3,
    down: 0.5,
    shift: 0.2,
    header: [0.42, 0.36, 0.31, 0.31, 0.36, 0.42],
    opens: 0.182,
    soft: 4.2,
    edge: 0.9,
    sharp: 0.24,
    push: 0.5,
    rough: 0.12,
    even: 0.06,
    late: 0.003,
    skip: 0,
    join: 1.8,
    box: 6,
    pack: 0.62,
    mouth: 0.76,
    steep: 1,
    hiss: 0.45,
    aside: 0,
    exhaust: 3.1,
    thin: 200,
    quiet: 4,
    intake: 0.7,
    block: 1.5,
    tick: 0.25,
    knock: 1.1,
    whine: 0.03,
    whineAt: 33,
    charger: 0,
    pops: 0,
    lope: 0.012,
    bass: 1.1,
    hard: 0.8,
    pipes: [1.3, 0.5, 1.5, 0.36],
    twin: 0.05,
    rings: [
      [480, 7, 0.55],
      [930, 5, 0.8],
      [1420, 4, 0.9],
      [2150, 3, 0.8],
      [3300, 2, 0.6],
      [5100, 1.2, 0.35],
    ],
    level: [0.6, 0.55, 0.57, 0.41],
    simple: 1.1,
    stages: [
      {},
      { knock: 1.25, exhaust: 3.3, box: 4.5, pack: 0.5 },
      { charger: 0.05, chargerAt: 3100, box: 4, pack: 0.46, knock: 1.15, hiss: 0.55 },
      {
        charger: 0.06,
        chargerAt: 2650,
        box: 1.8,
        pack: 0.2,
        steep: 3,
        banks: 2,
        aside: 0.8,
        hiss: 0.6,
        knock: 1.15,
      },
    ],
  },
  v8: {
    ...EIGHT,
    banks: 2,
    idle: 760,
    top: 7000,
    tops: [0.42, 0.72, 1],
    launch: 0.46,
    up: 0.2,
    down: 0.42,
    shift: 0.14,
    header: [0.62, 0.66, 0.55, 0.58, 0.55, 0.58, 0.62, 0.66],
    opens: 0.176,
    soft: 2.7,
    edge: 0.5,
    sharp: 0.08,
    push: 0.5,
    rough: 0.16,
    even: 0.05,
    late: 0.004,
    skip: 0.01,
    join: 1.6,
    box: 4,
    pack: 0.42,
    mouth: 0.76,
    steep: 4,
    hiss: 0.34,
    aside: 0.62,
    exhaust: 1.7,
    thin: 210,
    quiet: 8.5,
    intake: 0.9,
    block: 0.4,
    tick: 0.5,
    knock: 0.02,
    whine: 0.012,
    whineAt: 18.7,
    pops: 0.05,
    lope: 0.03,
    bass: 1.15,
    hard: 0.8,
    pipes: [1.45, 0.42, 1.2, 0.3],
    twin: 0.09,
    rings: [
      [390, 7, 0.55],
      [760, 5, 0.65],
      [1350, 4, 0.6],
      [2300, 3, 0.5],
      [3700, 2, 0.35],
      [5400, 1.3, 0.25],
    ],
    level: [0.5, 0.54, 0.49, 0.55],
    simple: 1,
    stages: [
      {},
      {
        box: 3,
        pack: 0.32,
        steep: 6,
        pops: 0.09,
        header: [0.7, 0.72, 0.69, 0.71, 0.68, 0.7, 0.71, 0.73],
      },
      { box: 2.6, pack: 0.28, soft: 3.1, steep: 7, pops: 0.12, intake: 1.2, bass: 1.25, idle: 720 },
      {
        box: 1.35,
        pack: 0.08,
        soft: 3,
        steep: 10,
        pops: 0.22,
        intake: 1.8,
        throat: 0.16,
        rough: 0.3,
        skip: 0.12,
        lope: 0.09,
        idle: 860,
        bass: 1.2,
        top: 7400,
      },
    ],
  },
  ...V_BANKS,
}

/** The engine of a build with the parts of its stage. */
export function engineOf(build) {
  const id = Object.hasOwn(ENGINES, build?.engine) ? build.engine : 'electric'
  const base = ENGINES[id]
  const stage = Math.max(0, Math.min(3, build?.stage | 0))
  return { id, stage, ...base, ...base.stages[stage] }
}

// The turbines: how big, the tone of their blades at full speed, how loud.
const JETS = [
  [0, 0, 0],
  [0.5, 5200, 0.27],
  [0.66, 4700, 0.265],
  [0.9, 3700, 0.26],
  [1.05, 3900, 0.27],
  [1.3, 3300, 0.28],
]

/** The numbers for motors.vey. `at` is the list of its constants, P is their count. */
export function spec(build, at, rate = 48000) {
  const e = engineOf(build)
  const out = new Float32Array(at.SPEC)
  const jet = JETS[Math.max(0, Math.min(5, build?.turbine | 0))]
  out[at.P_LEVEL] = e.level[e.stage]
  out[at.P_BASS] = e.bass
  out[at.P_HISS] = e.hiss
  out[at.P_JET] = jet[0]
  out[at.P_JET_TONE] = jet[1]
  out[at.P_JET_LEVEL] = jet[2]
  out[at.P_SIMPLE] = e.simple ?? 1.35
  const seats = []
  if (e.electric) {
    out[at.P_KIND] = 1
    out[at.P_COILS] = e.coils
    out[at.P_TEETH] = e.teeth
    out[at.P_WHINE_AT] = e.ratio
    out[at.P_TOP] = e.top / 60 / e.ratio
  } else {
    const pipe = metres => Math.max(3, Math.min(500, Math.round((metres * rate) / 480)))
    const blower = (build?.intake | 0) === 4 && jet[0] ? 0.05 : 0
    Object.assign(out, {
      [at.P_KIND]: 2,
      [at.P_CYL]: e.fire.length,
      [at.P_RESONANCE]: e.resonance?.[0] ?? 0,
      [at.P_ORDER]: e.resonance?.[1] ?? 0,
      [at.P_PARTIAL]: e.resonance?.[2] ?? 0,
      [at.P_BANKS]: e.banks ?? 1,
      [at.P_OPENS]: e.opens,
      [at.P_SOFT]: e.soft / 1000,
      [at.P_EDGE]: e.edge / 1000,
      [at.P_SHARP]: e.sharp / 1000,
      [at.P_PUSH]: e.push,
      [at.P_ROUGH]: e.rough,
      [at.P_EVEN]: e.even,
      [at.P_LATE]: e.late,
      [at.P_SKIP]: e.skip,
      [at.P_JOIN]: e.join,
      [at.P_BOX]: e.box,
      [at.P_PACK]: e.pack,
      [at.P_MOUTH]: e.mouth,
      [at.P_STEEP]: e.steep,
      [at.P_ASIDE]: e.aside,
      [at.P_EXHAUST]: e.exhaust,
      [at.P_INTAKE]: e.intake,
      [at.P_BLOCK]: e.block,
      [at.P_TICK]: e.tick,
      [at.P_KNOCK]: e.knock,
      [at.P_WHINE]: e.whine,
      [at.P_WHINE_AT]: e.whineAt,
      [at.P_CHARGER]: e.charger ?? 0,
      [at.P_CHARGER_AT]: e.chargerAt ?? 0,
      [at.P_BLOWER]: blower,
      [at.P_POPS]: e.pops,
      [at.P_LOPE]: e.lope,
      [at.P_HARD]: e.hard,
      [at.P_COLLECT]: pipe(e.pipes[0]),
      [at.P_MUFFLER]: pipe(e.pipes[1]),
      [at.P_TAIL]: pipe(e.pipes[2]),
      [at.P_THROAT]: Math.max(3, Math.round(((e.throat ?? e.pipes[3]) * rate) / 345)),
      [at.P_TOP]: e.top / 60,
      [at.P_TWIN]: pipe(e.twin),
      [at.P_THIN]: e.thin,
      [at.P_QUIET]: e.quiet,
    })
    e.fire.forEach((angle, k) => {
      const half = e.banks === 2 && e.id === 'diesel' ? +(k > 2) : e.bank[k]
      seats.push([angle * turn, half, e.header[k]])
    })
  }
  return { spec: out, seats, rings: e.rings.map(([hz, ms, gain]) => [hz, ms / 1000, gain]) }
}
