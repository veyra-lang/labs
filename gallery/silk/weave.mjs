const titles = [
  'One loose thread',
  'Over the tea house',
  'Fishing line',
  'The high bough',
  'First ribbon',
  'Under the bridge',
  'Two nets',
  'Summer wind',
  'Hen and crane',
  'Twin peaks',
  'Bamboo gate',
  'Over the bells',
  'Sandalwood',
  'The red tassel',
  'Night market',
  'Courier knot',
  'Needle eye',
  'Second bell',
  'The kite maker',
  'Three signals',
  'Still water',
  'The long climb',
  'Cedar needle',
  'The wrapped spar',
  'Wind bell',
  'Low crossing',
  'Loosen the knot',
  'Gold leaf',
  'Cross the valley',
  'The old temple',
  'Trading places',
  'Snow line',
  'The hollow pine',
  'Bronze bell',
  'Chapel roof',
  'Half a ladder',
  'Crosswind',
  'The last low road',
  'Map of ice',
  'Four banners',
  'Porcelain moon',
  'Red in the snow',
  'Alternating steps',
  'Moth lantern',
  'The loose pin',
  'Silk road',
  'Court of birds',
  'Hilltop shrine',
  'A final ascent',
  'The five knots',
]
export const scenery = [
  ['#e9c097', '#f6e2b9', '#d5d9bb'],
  ['#80bbb3', '#ddf1d8', '#dcc79a'],
  ['#e78a53', '#ffe1b7', '#cdbb9c'],
  ['#8197b6', '#d7e8f4', '#fff0d6'],
  ['#696c99', '#deabbb', '#eebc85'],
]
function pattern(a, index) {
  let line = ''
  for (let i = 1; i < 10; i++)
    if (a.forks[index] & (1 << i)) line += a.scarlet[index] & (1 << i) ? '↑' : '↓'
  return line
}
export function stretchMask(e, a, get) {
  const k = get('weaving') - 1,
    j = e.forkAhead()
  const total = pattern(a, k).length
  const collected = get('woven').toString(2).split('1').length - 1
  if (get('fault') >= 0) return 'Missed · rewind'
  return (
    collected +
    ' / ' +
    total +
    (j < 0 ? ' knots' : e.highGrip(j) ? ' · Need high ↑' : ' · Need low ↓')
  )
}
export function weaveBook({ a, get }, hooks) {
  return {
    ...hooks,
    color: '#ffe3a7',
    ink: '#302121',
    wash: '#8b3826',
    style:
      '.thread .fableNav #campaignOpen{background:#883422;color:#fff4d2}.thread.inFable #course,.thread.inFable #watch{display:none!important}.thread.inFable #tools{display:flex;justify-content:center;flex-wrap:nowrap}.thread.inFable #tools #swing{min-width:min(32vw,122px)}',
    art: '<path d="M24 145L63 19L118 145M42 145L77 60L98 145M22 145H140M62 43Q140 83 126 36L104 64"/><circle cx="126" cy="31" r="13"/><path d="M14 39Q65 67 89 26Q113 1 152 39"/>',
    chapters: [
      [
        'Tea valley',
        'The courier carries a spool to the mountain workshops. Read the arrows before catching a fork.',
        'Copper needle',
      ],
      [
        'The dye houses',
        'The first ribbons reach the dyers. Follow the marked route past the coloured flags.',
        'Indigo thread',
      ],
      [
        'A restless ridge',
        'Crosswinds change the approach to each grip. A pin under the branch shortens the swing.',
        'Wind bell',
      ],
      [
        'The snow line',
        'Updrafts lift the scarf above the snow. Let go on the rising arc.',
        'Snow crane',
      ],
      [
        'Five knots',
        'The far shrine needs a final ribbon. Keep a low net in reserve and time every release.',
        'Temple sash',
      ],
    ],
    level(n) {
      return {
        name: titles[n - 1],
        goal:
          'Forks ' +
          pattern(a, n - 1) +
          '. Choose high ↑ or low ↓ before each marked hook. Release on cue to tie it.',
        medal:
          'For three stars, land in ' +
          (a.weavePar[n - 1] / 120).toFixed(2) +
          ' s without a rescue or rewind.',
      }
    },
    result() {
      return (
        get('catches') +
        ' hooks · ' +
        get('wraps') +
        ' pivots · ' +
        get('elapsed').toFixed(2) +
        ' s'
      )
    },
    tip() {
      return get('fault') >= 0
        ? 'Switch the next path before you attach. Arrows mark the requested grip.'
        : 'Use Hook and Release as they light up. Slow cues give you time to react.'
    },
  }
}
