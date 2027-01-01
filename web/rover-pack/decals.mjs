// Race decals and medals, drawn as SVG.
//
// Every decal is a slanted die-cut vinyl on a grid of 160 x 120: a body in the
// colour of its kind, black ink, off-white, and at most one more colour.
//   yellow  the clock          red     racing others
//   orange  driving            blue    the road
// The number of a decal is part of the drawing, as on a real car.
const INK = '#0d0f0d'
const PAPER = '#fffdf2'
export const KINDS = {
  time: { body: '#ebff00', ink: INK, name: 'Clock' },
  race: { body: '#ff4327', ink: INK, name: 'Races' },
  drive: { body: '#ff9d1c', ink: INK, name: 'Driving' },
  road: { body: '#45c6ff', ink: INK, name: 'Road' },
  past: { body: '#8d958c', ink: INK, name: 'Earlier' },
}
const TILT = 0.2126 // tan 12 degrees: the slant of every shape in the game

const f = n => +n.toFixed(2)
/** A slanted box. x and y name its lower left corner on the page before the slant. */
const box = (x, y, w, h, fill, more = '') =>
  `<path d="M${f(x + h * TILT)} ${f(y)}h${f(w)}l${f(-h * TILT)} ${f(h)}h${f(-w)}z" fill="${fill}" ${more}/>`
const text = (s, x, y, size, fill = INK, more = '') =>
  `<text x="${f(x)}" y="${f(y)}" font-size="${size}" fill="${fill}" ${more}>${s}</text>`
/** Black strip with small letters. */
const strip = (s, x, y, w, fill = INK, on = PAPER) =>
  box(x, y, w, 17, fill) +
  text(s, x + w / 2 + 2, y + 13.4, 14, on, 'text-anchor="middle" letter-spacing=".6"')
const checker = (x, y, cols, rows, size, a = INK, b = PAPER) => {
  let out = box(x, y, cols * size, rows * size, b)
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if ((r + c) % 2)
        out += box(x + c * size + (rows - 1 - r) * size * TILT, y + r * size, size, size, a)
  return out
}
const chevrons = (x, y, n, size, fill = INK) =>
  Array.from(
    { length: n },
    (_, k) =>
      `<path d="M${f(x + k * size * 0.62)} ${y}h${f(size * 0.36)}l${f(size * 0.42)} ${f(size / 2)}l${f(-size * 0.42)} ${f(size / 2)}h${f(-size * 0.36)}l${f(size * 0.42)} ${f(-size / 2)}z" fill="${fill}"/>`,
  ).join('')
/** The rover from the front: black face, two tall lights, the puck on top. */
const face = (x, y, s, { body = INK, light = PAPER, edge = 'none' } = {}) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-27 6h11v22h-11zM16 6h11v22H16z" fill="${INK}"/><path d="M-8-32q0-3 3-3H5q3 0 3 3v7H-8z" fill="${body}"/><path d="M-15-26h30q7 0 7.500 7l1.500 31q0 7-7 7h-34q-7 0-7-7l1.500-31q.500-7 7.500-7z" fill="${body}" stroke="${edge}" stroke-width="2"/><path d="M-13.500-15h6v24h-6zM7.500-15h6v24h-6z" fill="${light}"/></g>`
/** The rover from the side, driving to the right: box, black face, six wheels, the pennant. */
const side = (
  x,
  y,
  s,
  {
    body = PAPER,
    front = INK,
    wheels = INK,
    hub = body,
    flag = '#ff4327',
    light = PAPER,
    turn = 0,
  } = {},
) =>
  `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${s})"><path d="M-29-44h2.200v30h-2.200z" fill="${wheels}"/><path d="M-27-44l15 3.500-3.500 3.500 1.500 4-13-1z" fill="${flag}"/><path d="M-31-21h45V8h-47v-26q0-3 2-3z" fill="${body}"/><path d="M12-23h14q6 0 7 6l3 20q.600 5-5 5H12zM16-30q0-2 2-2h7q2 0 2 2v7H16z" fill="${front}"/><path d="M28.500-15l2.800 0 1.800 14h-3z" fill="${light}"/>${[-23, 0, 23].map(c => `<circle cx="${c}" cy="10" r="10.500" fill="${wheels}"/><circle cx="${c}" cy="10" r="4" fill="${hub}"/>`).join('')}</g>`
/** The pennant of the rover on its mast. */
const pennant = (x, y, s, fill, mast = INK) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0h3.600l-8 56h-3.600z" fill="${mast}"/><path d="M4 2l34 7-6 9 3 9-34-3z" fill="${fill}"/></g>`
const SPARK = 'M3-11L-7 2H-1L-3.500 11 7-2.500H1z'
const STAR =
  'M0-11.500L3.200-4.200 11-3.600 5.100 1.600 6.900 9.300 0 5.200-6.900 9.300-5.100 1.600-11-3.600-3.200-4.200z'
/** Gold and red gold: the face, the shade, the light, the art on it. */
const YELLOW = ['#ffbe1a', '#c47a00', '#fff0a6', '#8f5200']
const ROSE = ['#ff6a4d', '#a3203f', '#ffd0b0', '#7c0f35']
/** A coin with its middle at x, y, 40 wide: the big one has a star instead of the bolt. */
const coin = (x, y, s, big = false, turn = 0) => {
  const [main, dark, light, ink] = big ? ROSE : YELLOW
  return `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${s})"><circle cx="1.600" cy="1.800" r="20" fill="${dark}"/><circle r="20" fill="${main}"/><path d="M-14.200-14.200A20 20 0 0 1 14.200-14.200L11-11A15.500 15.500 0 0 0-11-11z" fill="${light}"/><circle r="15" fill="none" stroke="${ink}" stroke-width="1.800"/><path d="${big ? STAR : SPARK}" fill="${ink}"/></g>`
}
/** The fire of a turbine, blowing to the left. */
const flame = (x, y, s) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M14-9L-2-12 3-6-14-3-4 1-12 7 4 6 1 11 14 8z" fill="#ff4327"/><path d="M14-5L4-6 7-2-3 0 7 3 4 6 14 5z" fill="#ffe45c"/></g>`
/** The coin of the game: the counter, the money and the big ones of a circuit. */
export const coinIcon = `<svg class="icon coin" viewBox="-21.500 -21.500 45 45" aria-hidden="true">${coin(0, 0, 1)}</svg>`
export const bigCoinIcon = `<svg class="icon coin" viewBox="-21.500 -21.500 45 45" aria-hidden="true">${coin(0, 0, 1, true)}</svg>`

/** The sign belongs to the number. The coin is always the first flex item. */
export const money = (n, format) => {
  const value = Math.round(n).toLocaleString('en-US')
  const text = format === 'gain' ? '+' + value : value
  const label = text
  return `<span class="money" role="text" aria-label="${label} credits">${coinIcon}${text}</span>`
}

// ---- medals: the wheel of the rover with its six bolts ----
export const METAL = {
  author: ['#1fe39a', '#0b7f58', '#c9ffe9'],
  gold: ['#ffc21f', '#a86a00', '#fff1b8'],
  silver: ['#cdd6db', '#6d7a82', '#ffffff'],
  bronze: ['#d07b42', '#7a3f18', '#ffd3b0'],
}
const rim = (x, y, r, [main, dark, light]) =>
  `<g transform="translate(${x} ${y}) scale(${f(r / 24)})"><path d="${Array.from(
    { length: 12 },
    (_, k) => {
      const a = (k * Math.PI) / 6
      const c = (b, q) => f(Math.cos(a + b) * q) + ' ' + f(Math.sin(a + b) * q)
      return `${k ? 'L' : 'M'}${c(-0.17, 24)}L${c(0.17, 24)}L${c(0.21, 21)}L${c(0.31, 21)}`
    },
  ).join(
    '',
  )}z" fill="${dark}"/><circle r="19.500" fill="${main}"/><path d="M-13.800-13.800A19.500 19.500 0 0 1 13.800-13.800L9-9A12.700 12.700 0 0 0-9-9z" fill="${light}" opacity=".75"/><circle r="12.600" fill="${dark}"/><circle r="11" fill="${main}"/>${Array.from(
    { length: 6 },
    (_, k) =>
      `<circle cx="${f(Math.cos((k * Math.PI) / 3 + 0.26) * 15.6)}" cy="${f(Math.sin((k * Math.PI) / 3 + 0.26) * 15.6)}" r="1.900" fill="${dark}"/>`,
  ).join('')}<path d="M-1.500-7h6.500L1.500 7H-5z" fill="${dark}"/></g>`

/** A medal of Time attack. `none` is the empty place for it. */
export function medalArt(name) {
  return METAL[name]
    ? `<svg class="medal" data-medal="${name}" viewBox="-26 -26 52 52" aria-hidden="true">${rim(0, 0, 25, METAL[name])}</svg>`
    : `<svg class="medal none" data-medal="none" viewBox="-26 -26 52 52" aria-hidden="true"><circle r="21" fill="#0006" stroke="currentColor" stroke-opacity=".42" stroke-width="2.200" stroke-dasharray="7 4"/><path d="M-1.500-7h6.500L1.500 7H-5z" fill="currentColor" opacity=".3"/></svg>`
}

// ---- outlines ----
const slant = (x, y, w, h) => `M${f(x + h * TILT)} ${y}h${w}l${f(-h * TILT)} ${h}h${-w}z`
const SHAPES = {
  // a number plate
  plate: slant(9, 20, 126, 80),
  // two plates, the lower one moved to the right
  step: 'M26 14h92l-7 33h32l-11 57H28l8-38H15z',
  // the pennant of the rover
  flag: 'M18 16l128 13-20 25 11 27-116 21z',
  // an arrow for speed
  arrow: 'M30 20h86l32 40-49 41H13l31-41z',
  // a sign at the road
  sign: 'M36 12h84l28 30-8 42-32 26H29L12 82l9-44z',
}

const GOLD = METAL.gold[0]
const GREEN = METAL.author[0]
const BLUE = '#1f63ff'
const ghost = {
  body: '#8fd0ff',
  front: BLUE,
  wheels: BLUE,
  hub: '#8fd0ff',
  flag: BLUE,
  light: '#fff',
}
const mid = 'text-anchor="middle"'

// id: [outline, ink on it]. `n` is the number of circuits.
const ART = {
  daily: ['plate', () => rim(52, 60, 33, METAL.bronze) + text('1st', 86, 77, 46)],
  medal10: [
    'step',
    () =>
      text('10', 40, 66, 60) +
      rim(66, 81, 16, METAL.bronze) +
      rim(92, 81, 16, METAL.silver) +
      rim(118, 81, 16, METAL.gold),
  ],
  all: [
    'plate',
    n =>
      checker(26, 20, 12, 2, 10) +
      text(n, 76, 83, 50, INK, mid) +
      strip('of ' + n + ' medals', 9, 83, 126),
  ],
  gold10: [
    'step',
    () =>
      box(26, 14, 92, 33, INK) +
      text('Gold', 76, 42, 33, GOLD, mid) +
      text('10', 42, 97, 56) +
      rim(115, 74, 22, METAL.gold),
  ],
  ace: [
    'plate',
    () =>
      box(16, 26, 119, 45, INK) +
      rim(46, 49, 28, METAL.author) +
      chevrons(82, 34, 3, 29, GREEN) +
      text('Author', 74, 94, 24, INK, mid),
  ],
  author10: [
    'step',
    () =>
      box(26, 14, 92, 33, INK) +
      text('Author', 76, 41, 29, GREEN, mid) +
      text('10', 42, 97, 56) +
      rim(115, 74, 22, METAL.author),
  ],
  islands: [
    'plate',
    () =>
      [
        ['#d8361c', 0],
        ['#f0c67c', 1],
        ['#1f9a4e', 2],
        ['#e9f6ff', 3],
        ['#1f63ff', 4],
      ]
        .map(([c, k]) => box(26 + k * 22, 26, 18, 44, c, `stroke="${INK}" stroke-width="2.600"`))
        .join('') + strip('5 islands', 9, 80, 126),
  ],
  faster: [
    'arrow',
    () =>
      box(40, 28, 76, 11, INK) +
      box(50, 43, 58, 11, INK) +
      box(60, 58, 38, 11, INK) +
      text('10×', 31, 97, 30) +
      chevrons(114, 47, 1, 28, INK),
  ],
  green: [
    'plate',
    () =>
      [26, 36, 30, 46]
        .map((h, k) =>
          box(
            29 + k * 26,
            73 - h,
            18,
            h,
            k === 3 ? GREEN : INK,
            k === 3 ? `stroke="${INK}" stroke-width="2.600"` : '',
          ),
        )
        .join('') + strip('All ahead', 9, 80, 126),
  ],
  duel: ['plate', () => side(58, 58, 0.98, ghost) + side(92, 72, 1.04)],
  win: [
    'flag',
    () => text('1', 40, 94, 80, PAPER) + text('st', 73, 60, 31, PAPER) + checker(74, 68, 5, 2, 11),
  ],
  win25: [
    'plate',
    () => checker(26, 20, 12, 1, 10) + text('25', 67, 90, 68, PAPER, mid) + text('W', 103, 90, 34),
  ],
  podium10: [
    'step',
    () =>
      box(33, 63, 29, 35, PAPER) +
      box(63, 46, 29, 52, INK) +
      box(93, 72, 29, 26, PAPER) +
      text('1', 73, 76, 27, PAPER) +
      text('2', 40, 90, 23) +
      text('3', 100, 94, 20) +
      text('10×', 36, 40, 27, PAPER),
  ],
  row3: [
    'arrow',
    () =>
      [0, 1, 2]
        .map(
          k =>
            box(26 + k * 30, 33, 25, 54, k === 2 ? INK : PAPER) +
            text('1', 34 + k * 30, 76, 46, k === 2 ? PAPER : INK),
        )
        .join(''),
  ],
  last: [
    'arrow',
    () => text('6', 38, 77, 40, PAPER) + chevrons(66, 48, 2, 26) + text('1', 104, 87, 72, INK),
  ],
  late: [
    'plate',
    () =>
      checker(108, 20, 2, 8, 10) +
      side(48, 45, 0.7, { body: INK, front: PAPER, light: INK, hub: PAPER, flag: PAPER }) +
      side(84, 82, 0.78) +
      box(17, 78, 27, 3.4, PAPER) +
      box(15, 87, 33, 3.4, PAPER),
  ],
  kinds3: [
    'plate',
    () =>
      face(38, 62, 0.92) +
      face(76, 62, 0.92, { body: PAPER, light: INK }) +
      face(114, 62, 0.92, { body: '#ffd23e', light: INK }),
  ],
  kinds: [
    'step',
    () =>
      face(48, 47, 0.62) +
      face(76, 47, 0.62, { body: PAPER, light: INK }) +
      face(104, 47, 0.62, { body: '#ffd23e', light: INK }) +
      text('All', 62, 97, 42, PAPER) +
      checker(112, 78, 3, 2, 9),
  ],
  photo: [
    'plate',
    () =>
      checker(104, 20, 2, 8, 10) +
      side(60, 45, 0.68, { flag: INK }) +
      side(52, 82, 0.68, { body: INK, front: PAPER, light: INK, hub: PAPER, flag: PAPER }),
  ],
  clean: [
    'plate',
    () => text('0', 25, 87, 78, PAPER) + text('hits', 68, 62, 31) + checker(65, 68, 6, 2, 9),
  ],
  online: ['sign', () => face(57, 62, 1.02) + face(105, 62, 1.02, { body: PAPER, light: INK })],
  online50: ['flag', () => text('50', 32, 89, 66, PAPER) + pennant(105, 32, 0.95, INK)],
  launch: [
    'arrow',
    () =>
      box(38, 29, 78, 29, INK) +
      '<circle cx="55" cy="43.500" r="9" fill="#5a1a12"/><circle cx="78" cy="43.500" r="9" fill="#54420c"/><circle cx="101" cy="43.500" r="10" fill="#39ff7a"/>' +
      text('Go', 32, 95, 34) +
      chevrons(68, 68, 3, 26),
  ],
  drift: [
    'sign',
    () =>
      `<g fill="none" stroke="${INK}"><path d="M40 98C82 94 104 70 100 20" stroke-width="13" stroke-dasharray="6 2.600"/><path d="M66 101C106 96 130 70 126 34" stroke-width="13" stroke-dasharray="6 2.600"/></g>` +
      text('25', 29, 62, 42, PAPER),
  ],
  driftkm: [
    'arrow',
    () =>
      `<path d="M34 88C62 88 56 66 82 66S104 80 124 56" fill="none" stroke="${INK}" stroke-width="13" stroke-dasharray="6 2.600"/>` +
      text('1 km', 40, 54, 36, PAPER),
  ],
  air: [
    'flag',
    () =>
      side(88, 56, 0.98, { turn: -13 }) +
      `<path d="M25 97l44-10v7l-44 7z" fill="${INK}"/>` +
      box(78, 84, 34, 4, INK) +
      box(90, 76, 18, 4, INK),
  ],
  draft: [
    'plate',
    () =>
      side(108, 66, 0.74) +
      side(48, 66, 0.74, { body: INK, front: PAPER, light: INK, hub: PAPER, flag: INK }) +
      [86, 92].map((y, k) => box(17 + k * 8, y, 104 - k * 22, 3.4, PAPER)).join(''),
  ],
  near: [
    'plate',
    () =>
      box(27, 25, 104, 32, INK) +
      box(13, 63, 104, 32, PAPER) +
      text('07', 40, 52, 30, PAPER) +
      text('22', 28, 90, 30) +
      `<path d="M96 38l5 13 13-7-6 13 14 4-14 4 3 14-11-9-9 11-1-14-15 2 12-8-9-11 14 2z" fill="#ffe600" stroke="${INK}" stroke-width="2.600" stroke-linejoin="round"/>`,
  ],
  first: ['sign', () => checker(24, 79, 11, 2, 10) + face(82, 52, 1.1)],
  nut30: ['sign', () => coin(46, 62, 1.25, true, -10) + text('30', 78, 81, 54)],
  nut150: [
    'sign',
    () =>
      coin(40, 58, 1.02, true, -12) +
      coin(100, 58, 1.02, true, 12) +
      coin(70, 50, 1.12, true) +
      box(66, 76, 74, 32, INK) +
      text('All', 78, 102, 32, PAPER),
  ],
  full: ['arrow', () => side(70, 66, 1.12) + flame(26, 62, 0.9) + chevrons(112, 47, 2, 24)],
  full2: [
    'step',
    () =>
      side(74, 34, 0.72, { body: '#ffd23e', hub: '#ffd23e' }) +
      flame(42, 32, 0.6) +
      side(90, 79, 0.88) +
      flame(50, 77, 0.74),
  ],
  km42: [
    'plate',
    () =>
      text('42.2', 75, 74, 56, INK, mid) +
      [0, 1, 2, 3].map(k => box(19 + k * 30, 84, 20, 6, PAPER)).join(''),
  ],
  streak7: [
    'step',
    () =>
      text('7', 40, 66, 60) +
      text('days', 67, 42, 24, PAPER) +
      Array.from({ length: 7 }, (_, k) =>
        box(35 + k * 13.2, 74, 9, 22, k === 6 ? PAPER : INK),
      ).join(''),
  ],
}

/** An old decal of a mode that is gone: its name on a plain plate. */
const old = name => [
  'plate',
  () => {
    const words = name.split(' ')
    const half = Math.ceil(words.length / 2)
    const rows = words.length > 1 ? [words.slice(0, half), words.slice(half)] : [words]
    return (
      rows
        .map((r, k) => {
          const s = r.join(' ')
          return text(
            s,
            78,
            (rows.length > 1 ? 50 : 62) + k * 24,
            Math.min(27, 190 / s.length),
            INK,
            'text-anchor="middle"',
          )
        })
        .join('') + checker(15, 87, 12, 1, 9.6)
    )
  },
]

let serial = 0
/** The drawing of one achievement. Rare ones carry gradients that `shine` moves. */
export function decal(item, { got = true, circuits = 50 } = {}) {
  const [shape, ink] = item.past ? old(item.name) : ART[item.id]
  const { body } = KINDS[item.past ? 'past' : item.kind]
  const d = SHAPES[shape]
  const id = 'v' + serial++
  const rare = got ? (item.rare ?? 0) : 0
  const edge = rare
    ? `<radialGradient id="${id}e" gradientUnits="userSpaceOnUse" cx="34" cy="12" r="96"><stop offset="0" stop-color="#fff"/><stop offset=".28" stop-color="${rare > 1 ? '#ffe9a8' : '#e8ece4'}"/><stop offset=".62" stop-color="${rare > 1 ? '#c28a1e' : '#7d857c'}"/><stop offset="1" stop-color="${rare > 1 ? '#6b4708' : '#3b413b'}"/></radialGradient>`
    : ''
  const foil =
    rare > 1
      ? `<linearGradient id="${id}f" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="70" y2="42" spreadMethod="repeat">${['#ff5ea8', '#ffe45c', '#5cffb0', '#5cc8ff', '#b78bff', '#ff5ea8'].map((c, k) => `<stop offset="${k / 5}" stop-color="${c}"/>`).join('')}</linearGradient>`
      : ''
  const face = got
    ? `<path d="${d}" fill="${body}"/>${foil ? `<path class="foil" d="${d}" fill="url(#${id}f)"/>` : ''}<g clip-path="url(#${id}c)">${ink(circuits)}</g><path class="gloss" d="${d}" fill="url(#gloss)"/>`
    : `<path class="backing" d="${d}"/><g class="print" clip-path="url(#${id}c)">${ink(circuits)}</g>`
  return `<svg class="vinyl ${got ? 'got' : 'blank'}" viewBox="0 0 160 120" aria-hidden="true" data-rare="${rare}" style="--body:${body}"><defs><clipPath id="${id}c"><path d="${d}"/></clipPath>${edge}${foil}<linearGradient id="gloss" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".42" stop-color="#fff" stop-opacity=".05"/><stop offset=".43" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><path class="cut" d="${d}" ${edge ? `style="fill:url(#${id}e);stroke:url(#${id}e)"` : ''}/>${face}</svg>`
}
/** Move the light of a rare decal to a point of its own drawing. */
export function shine(svg, x, y) {
  const edge = svg.querySelector('radialGradient')
  edge?.setAttribute('cx', x.toFixed(1))
  edge?.setAttribute('cy', y.toFixed(1))
  const foil = svg.querySelector('linearGradient[spreadMethod]')
  foil?.setAttribute(
    'gradientTransform',
    `translate(${(x * 0.9).toFixed(1)} ${(y * 0.6).toFixed(1)})`,
  )
}
export const drawn = id => !!ART[id]
export const outline = item => SHAPES[(item.past ? old(item.name) : ART[item.id])[0]]
