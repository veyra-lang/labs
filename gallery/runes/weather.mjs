import { circle, line, txt, gradient, rect, glow, shape } from '../paint.mjs'
const stages = [
  'Brook at dawn',
  'The far bank',
  'Returning spark',
  'Blue shadows',
  'First orchard',
  'Mill dam',
  'Willow bend',
  'Two pools',
  'Crossing lights',
  'Swans at dusk',
  'Twin roots',
  'Backwater',
  'A bridge of mist',
  'The salt cliff',
  'A cloud opens',
  'Two springs',
  'Pool of stars',
  'Wind on the lake',
  'Silver scissors',
  'Lily lock',
  'Winter pass',
  'Ice over slate',
  'North crest',
  'Hot spring',
  'The water stair',
  'Stones rise',
  'Sunken cot',
  'Valley of glass',
  'The high cistern',
  'Through the moraine',
  'River of lanterns',
  'A flooded keep',
  'Shelter in the dark',
  'The star ladder',
  'Ship of snow',
  'A second moon',
  'The empty village',
  'Three bridges',
  'Light on the eaves',
  'The mountain road',
  'The crooked stream',
  'East wind',
  'Two peaks at dusk',
  'A gap in the rain',
  'The stranded ferry',
  'Wind against stone',
  'Six fallen pines',
  'The old aqueduct',
  'Slipstream',
  'The last rain',
]
const forms = [
  '',
  'Brook',
  'Upward bolt',
  'Twin pools',
  'Ice crest',
  'Water stair',
  'High lake',
  'Shifting fork',
  'Floodgate',
]
const wash = ['#c49d2c1c', '#0c897235', '#5ba8e24b', '#15134a62', '#61114c47']

export function weatherBook({ get, a }, hooks) {
  return {
    ...hooks,
    color: '#ffdb9c',
    ink: '#082633',
    wash: '#146455',
    art: '<path d="M12 108 57 42 79 74 105 27 149 108M24 118Q38 104 52 118T80 118T108 118T136 118M65 94L91 61 85 81 99 81 73 111 80 94Z"/><circle cx="34" cy="27" r="13"/><path d="M28 140H132M42 133H54M103 133H115"/>',
    style: `.inFable.runes :is(#fieldNotes,#guardian,#teach,#restore,#again,.hint){display:none!important}
  .inFable.runes #tools{display:flex;justify-content:center;align-items:center}
  .inFable.runes #tools button{padding-inline:13px}
  @media(max-width:409px){.runes header.fableNav #brand strong{font-size:14px}}
  @media(max-height:500px) and (orientation:landscape){
        .inFable.runes #spellStatus{flex-flow:row wrap;column-gap:9px;justify-content:center}
        .inFable.runes #spellCue{order:1;flex-basis:100%}
      }
      @media(max-width:365px){.inFable.runes #spellCue{font-size:11px}}
  `,
    chapters: [
      [
        'Spring thaw',
        'Trace Summit to lift rock, Tide to water a root and Bolt to light it. Start each stroke at the gold dot.',
        'Reed whistle',
      ],
      [
        'The confluence',
        'Twin pools need two showers. Pour down one bank, then reverse to fill the other.',
        'River glass',
      ],
      [
        'Icebound',
        'Raise a second crest to split the stream. A gold dot at the foot of a Bolt means draw upwards.',
        'Snow lily',
      ],
      [
        'Lantern valley',
        'Rain waits in the basin when you change the ridge. Light every root before you lose three sparks.',
        'Cloud lantern',
      ],
      [
        'The high flood',
        'Choose the first bank at each shifting fork. Follow the new course as the floodgates rise.',
        'Storm bell',
      ],
    ],
    level(n) {
      const route = Array.from(a.spillways.slice((n - 1) * 3, n * 3)).filter(Boolean)
      return {
        name: stages[n - 1],
        goal:
          route
            .map(i => forms[Math.abs(i)] + ' ' + (Math.abs(i) === 7 ? '↔' : i > 0 ? '→' : '←'))
            .join('  ·  ') +
          '. Light ' +
          route.length +
          (route.length === 1 ? ' root.' : ' roots.'),
        medal: 'One star for each spark kept. A wrong stroke or an empty timer spends one.',
      }
    },
    result() {
      return get('roundNo') + ' strokes matched · ' + get('hearts') + ' of 3 sparks kept'
    },
    tip() {
      return get('misdirected')
        ? 'Start at the gold dot and follow the arrow. A rising Bolt begins at the bottom.'
        : 'Use Tap points for tricky strokes. Place the corners in order, then press Cast.'
    },
  }
}
export function traceHint({ get, e }, target, dots) {
  if (!get('running'))
    return dots
      ? 'Tap corners from the gold dot, then Cast.'
      : 'Start at the gold dot. Trace in one stroke.'
  if (target === 0)
    return get('peaks') ? 'Lift a second crest from the dot.' : 'Raise the ridge from the dot.'
  if (target === 1)
    return e.chooseBank()
      ? 'Either bank. Choose a starting end.'
      : 'Flow ' + (get('slope') < 0 ? 'left' : 'right') + ' from the gold dot.'
  return e.strokeBackward() ? 'Draw upwards from the gold dot.' : 'Strike down from the gold dot.'
}
export function weather({ g, w, h, get }, n, t) {
  const chapter = Math.floor((n - 1) / 10)
  rect(g, 0, 0, w, h, gradient(g, 0, 0, 0, h, wash[chapter], '#07163206'))
  if (chapter === 2) {
    for (let i = 0; i < 38; i++) {
      const x = (0.5 + 0.49 * Math.sin(i * 1.52) + Math.sin(i + t * 0.57) * 0.02) * w,
        y = ((i * 0.239 + t * 0.058) % 1) * h
      circle(g, x, y, 1.3 + (i % 3) * 0.51, '#f3fcff90')
    }
  }
  if (chapter === 3) {
    for (let i = 0; i < 12; i++) {
      const x = (0.04 + 0.391 * ((i * 0.618) % 1)) * w,
        y = (0.93 - ((i * 0.367 + t * 0.047) % 1) * 0.84) * h
      const r = 4 + (i % 4) * 1.3
      glow(g, x, y, r * 3.1, '#ffb45c5e')
      shape(
        g,
        [
          [x - r, y - r],
          [x + r, y - r],
          [x + r * 0.62, y + r],
          [x - r * 0.62, y + r],
        ],
        '#ef7546af',
        '#ffdf84aa',
        1,
      )
      circle(g, x, y + 1, 1.7, '#fffebe')
    }
  }
  if (chapter === 4) {
    const count = get('effect') === 1 ? 127 : 51
    for (let i = 0; i < count; i++) {
      const y = ((t * (0.73 + (i % 4) * 0.06) + i * 0.167) % 1) * h
      const x = ((i * 0.382) % 1) * w - 0.15 * y
      line(
        g,
        [
          [x, y],
          [x - 3, y + 20],
        ],
        '#dbe7fd42',
        1,
      )
    }
  }
}
// A ribbon shows real root progress and the direction of the opening shower.
export function roots({ g, get, a, scale }, passage, x, row, r) {
  const n = get('roots'),
    current = get('ritual')
  const span = Math.max(83 / scale, Math.min(129, r * 1.08))
  for (let i = 0; i < n; i++) {
    const cx = x + (i - (n - 1) / 2) * span,
      v = a.spillways[(passage - 1) * 3 + i]
    const colour = i < current ? '#ffda88' : i === current ? '#b4fcff' : '#83a4b9'
    if (i + 1 < n)
      line(
        g,
        [
          [cx + 22, row],
          [cx + span - 22, row],
        ],
        '#d6e5f181',
        1.3,
      )
    if (i === current) glow(g, cx, row, 33, '#58ecd438')
    circle(g, cx, row, 20, '#041d28dc', colour, 1.5)
    txt(
      g,
      i < current ? '✦' : Math.abs(v) === 7 ? '↔' : v > 0 ? '→' : '←',
      cx,
      row,
      Math.max(21, 12 / scale),
      colour,
      'center',
    )
    txt(
      g,
      forms[Math.abs(v)],
      cx,
      row + Math.max(36, 15 / scale),
      Math.max(13, 10 / scale),
      colour,
      'center',
    )
  }
}
